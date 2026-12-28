import fs from 'fs/promises';
import type { FileHandle } from 'fs/promises';
import type { PrismaClient } from '../prismaClient';
import { createDb } from '../prismaClient';
import { readSchemaShape, diffSchemaShapes } from './schemaShape';
import type { BackupValidation } from './backupDtoTypes';

// 応答の型は Prisma 非依存の DTO ファイルに置き、フロントはそこを import する
export type { BackupSummary, BackupValidation } from './backupDtoTypes';

/**
 * DB 復元の検査ヘルパ。**復元そのものはやらない**（それは `restoreDatabase.ts`）— 候補ファイルを
 * 「復元してよいか」判定して人向けの理由を返すところまでが責務。
 *
 * 検査は「壊れていないか（ファイル形式→整合性）」→「今のサーバーと同じ形か（スキーマ）」→
 * 「復元すると詰まないか（admin 0人ガード）」の順に安い/危険なものから並べ、
 * 最初に引っかかったところで打ち切る（`ok:false` で即 return）。
 * スキーマ形状の読み取り・比較は `./schemaShape` に分離している。
 */

/** SQLite のファイル先頭16バイトの既定マジックナンバー */
const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'utf8');

async function readFirstBytes(filePath: string, length: number): Promise<Buffer> {
  let handle: FileHandle | undefined;
  try {
    handle = await fs.open(filePath, 'r');
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, 0);
    return buffer;
  } finally {
    await handle?.close();
  }
}

/** `PRAGMA integrity_check` を読む。行が複数返ることがあるため先頭だけで正誤を見て、残りは details 用に持つ */
async function checkIntegrity(
  db: PrismaClient
): Promise<{ ok: true } | { ok: false; lines: string[] }> {
  const rows = await db.$queryRawUnsafe<Record<string, unknown>[]>('PRAGMA integrity_check');
  const lines = rows.map((row) => String(Object.values(row)[0]));
  if (lines[0] === 'ok') return { ok: true };
  return { ok: false, lines: lines.slice(0, 5) };
}

/**
 * 候補ファイルを検査する。本体 `currentDb` には読み取りしかしない。
 * 候補は別インスタンスで開き、経路によらず必ず `$disconnect` する。
 */
export async function validateBackupFile(
  candidatePath: string,
  currentDb: PrismaClient
): Promise<BackupValidation> {
  let sizeBytes: number;
  try {
    sizeBytes = (await fs.stat(candidatePath)).size;
  } catch {
    return { ok: false, reason: 'ファイルを読めません' };
  }

  let header: Buffer;
  try {
    header = await readFirstBytes(candidatePath, SQLITE_HEADER.length);
  } catch {
    return { ok: false, reason: 'ファイルを読めません' };
  }
  if (!header.equals(SQLITE_HEADER)) {
    return { ok: false, reason: 'SQLite のファイルではありません' };
  }

  const candidateDb = createDb(`file:${candidatePath}`);
  try {
    let integrity: Awaited<ReturnType<typeof checkIntegrity>>;
    try {
      integrity = await checkIntegrity(candidateDb);
    } catch (error) {
      return { ok: false, reason: 'ファイルが壊れています', details: [String(error)] };
    }
    if (!integrity.ok) {
      return { ok: false, reason: 'ファイルが壊れています', details: integrity.lines };
    }

    const [currentShape, candidateShape] = await Promise.all([
      readSchemaShape(currentDb),
      readSchemaShape(candidateDb)
    ]);
    const schemaDiff = diffSchemaShapes(currentShape, candidateShape);
    if (schemaDiff.length > 0) {
      return { ok: false, reason: 'スキーマが現在のサーバーと違います', details: schemaDiff };
    }

    const [users, adminUsers, contents, journalModeRows] = await Promise.all([
      candidateDb.user.count(),
      candidateDb.user.count({ where: { role: 'admin' } }),
      candidateDb.content.count(),
      candidateDb.$queryRawUnsafe<{ journal_mode?: string }[]>('PRAGMA journal_mode')
    ]);

    if (adminUsers === 0) {
      return {
        ok: false,
        reason: '管理者が 1 人もいないため、復元すると誰もログインできなくなります'
      };
    }

    return {
      ok: true,
      summary: {
        users,
        adminUsers,
        contents,
        sizeBytes,
        journalMode: journalModeRows[0]?.journal_mode ?? 'unknown'
      }
    };
  } finally {
    await candidateDb.$disconnect();
  }
}

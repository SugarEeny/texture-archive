import fs from 'fs/promises';
import path from 'path';
import type { PrismaClient } from './prismaClient';
import { buildTimestampedFileName } from './timestampedFileName';

/** バックアップファイル名を組み立てる（例: ta-backup-20260812-090503.db） */
export function buildBackupFileName(now: Date): string {
  return buildTimestampedFileName('ta-backup', 'db', now);
}

async function statOrNull(target: string): Promise<{ isDirectory(): boolean } | null> {
  try {
    return await fs.stat(target);
  } catch {
    return null;
  }
}

/**
 * 稼働中でも整合した DB スナップショットを 1 ファイルで書き出す。
 *
 * WAL モードでは `.db` を単純コピーしても未チェックポイントの `-wal` を取りこぼして
 * 不整合になるため、SQLite に一貫したスナップショットを作らせる `VACUUM INTO` を使う。
 * 読み取りトランザクションとして走るので書き込みをブロックしない。
 *
 * @param dest 既存ディレクトリならその中にタイムスタンプ名で作る。それ以外はファイルパスとして扱う
 * @returns 実際に書き出したファイルの絶対パス
 */
export async function backupDatabase(db: PrismaClient, dest: string): Promise<string> {
  const resolved = path.resolve(dest);
  const destStat = await statOrNull(resolved);
  const target = destStat?.isDirectory()
    ? path.join(resolved, buildBackupFileName(new Date()))
    : resolved;

  // VACUUM INTO は出力先が既存だと失敗する。SQLite 任せだと理由の分からないエラーになるため先に弾く
  if (await statOrNull(target)) {
    throw new Error(`バックアップ先が既に存在します: ${target}`);
  }

  const parent = path.dirname(target);
  if (!(await statOrNull(parent))) {
    throw new Error(`バックアップ先のディレクトリが存在しません: ${parent}`);
  }

  await db.$executeRawUnsafe('VACUUM INTO ?', target);
  return target;
}

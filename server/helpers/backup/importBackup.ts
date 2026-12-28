import fs from 'fs/promises';
import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { backupDatabase } from '../dbBackup';
import { logger } from '../logger';

/**
 * 取り込みの直前に DB のスナップショットを 1 つ残す。
 *
 * all-or-nothing でロールバックできても「全部間違った内容を**正しく**適用した」は防げない。
 * アプリ内の undo を作るより、実行直前の控えを 1 ファイル残す方が安く確実。
 *
 * 呼ぶ順序に意味がある: **①検証してエラー 0 件を確認 → ②ここ → ③トランザクションで書く**。
 * ①を先に置かないと、検証エラーで止まるたびにバックアップだけが溜まる。
 * また `VACUUM INTO` は**トランザクションの中では実行できない**ので、必ず tx を開く前に呼ぶ。
 */

/** 自分が作ったファイルの目印。世代整理はこの接頭辞のものしか消さない */
const BACKUP_PREFIX = 'ta-backup-';
const BACKUP_SUFFIX = '.db';

/** 残す世代数。1MB 級の DB を想定しているので 20 世代でも 20MB 程度 */
export const BACKUP_KEEP = 20;

export function backupDirOf(dataDir: string): string {
  return path.join(dataDir, 'backups');
}

/** `backupDatabase` は親ディレクトリが無いと投げるので、先に作っておく */
export async function ensureBackupDir(dataDir: string): Promise<string> {
  const dir = backupDirOf(dataDir);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

/**
 * 消すべきファイル名を返す純粋関数。
 *
 * **自分が作った命名のものだけを対象にする。** 人が置いたファイルを世代整理で消さない。
 * `buildTimestampedFileName` が `YYYYMMDD-hhmmss` を刻むので、名前順がそのまま時刻順になる。
 */
export function pruneBackups(names: readonly string[], keep: number): string[] {
  const mine = names
    .filter((name) => name.startsWith(BACKUP_PREFIX) && name.endsWith(BACKUP_SUFFIX))
    .sort()
    .reverse();
  return mine.slice(keep);
}

/**
 * 古い世代を消す。**失敗しても取り込みは成功のまま**にする
 * （副次的な後片付けで本処理を落とさない）。
 * @returns 実際に消した件数
 */
export async function pruneBackupDir(dataDir: string, keep = BACKUP_KEEP): Promise<number> {
  const dir = backupDirOf(dataDir);
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of pruneBackups(names, keep)) {
    try {
      await fs.unlink(path.join(dir, name));
      removed++;
    } catch (e) {
      logger.warn('master-csv', 'Failed to delete an old backup', { name, error: String(e) });
    }
  }
  return removed;
}

/**
 * バックアップを取る。**失敗したら投げる** — 呼び出し側は取り込みを中止すること。
 * 「取る」と言って取れないまま書くのが最悪の結末なので、ここは fail-closed にする。
 * @returns 作られたファイル名（絶対パスは返さない。人に見せる用）
 */
export async function createImportBackup(db: PrismaClient, dataDir: string): Promise<string> {
  const dir = await ensureBackupDir(dataDir);
  const written = await backupDatabase(db, dir);
  return path.basename(written);
}

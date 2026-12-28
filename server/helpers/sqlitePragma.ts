import type { PrismaClient } from './prismaClient';
import { logger } from './logger';

/**
 * SQLite の運用 pragma を適用する。
 *
 * - `journal_mode = WAL`: コミットのたびに rollback journal を作って複数回 fsync する
 *   （delete モード）のを避け、WAL への追記だけで済ませる。あわせて別プロセスからの
 *   読み取りが書き込みでブロックされなくなる（運用スクリプト / バックアップ用）。
 *   **DB ファイルに永続する pragma** なので実際に切り替わるのは初回のみ。
 * - `synchronous = NORMAL`: WAL とセットで使う定番。コミットごとの WAL fsync を省く。
 *   アプリのクラッシュではデータを失わないが、OS クラッシュ / 電源断で直近のコミットを
 *   失い得るトレードオフを許容している（メディアサーバー用途のため）。
 *
 * `PRAGMA journal_mode=WAL` は結果行を返すため `$executeRawUnsafe`（内部で
 * better-sqlite3 の `stmt.run()` を呼ぶ）では throw する。両方 `$queryRawUnsafe` を使う。
 */
export async function applySqlitePragmas(db: PrismaClient): Promise<void> {
  const rows = await db.$queryRawUnsafe<{ journal_mode?: string }[]>('PRAGMA journal_mode = WAL');
  const mode = rows[0]?.journal_mode;
  // 他プロセスが別モードで DB を掴んでいると、例外ではなく元のモードが返って黙って失敗する
  if (mode !== 'wal') {
    logger.warn('sqlite', 'Failed to enable WAL mode', { journalMode: mode });
  }

  await db.$queryRawUnsafe('PRAGMA synchronous = NORMAL');
}

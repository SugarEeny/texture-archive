/**
 * SQLite DB の整合スナップショットを 1 ファイルで書き出すスクリプト。
 *
 * 背景:
 *   WAL モードでは未チェックポイントの書き込みが `-wal` 側に残るため、稼働中の `.db` を
 *   単純コピー（SMB 越しの cp を含む）すると不整合なスナップショットになり得る。
 *   `VACUUM INTO` なら書き込みをブロックせず、一貫した単一ファイルを取り出せる。
 *
 * 実行:
 *   npm run db:backup -- <出力先ディレクトリ or ファイルパス>
 *
 *   出力先がディレクトリなら ta-backup-YYYYMMDD-hhmmss.db を中に作る。
 *   既存ファイルは上書きしない（世代を潰さないため）。
 */
import { createDb } from '../server/helpers/prismaClient';
import { getConfig } from '../server/config/appConfig';
import { backupDatabase } from '../server/helpers/dbBackup';
import { logger } from '../server/helpers/logger';

async function main(): Promise<void> {
  const dest = process.argv[2];
  if (!dest) {
    logger.error('backup', 'Usage: npm run db:backup -- <出力先ディレクトリ or ファイルパス>');
    process.exitCode = 1;
    return;
  }

  // createDb() の既定は DATABASE_URL 依存で相対パスの解決基準がずれるため、config から絶対パスを渡す
  const dbPath = getConfig().databasePath;
  const db = createDb(`file:${dbPath}`);
  try {
    const written = await backupDatabase(db, dest);
    logger.info('backup', 'Database backup created', { source: dbPath, dest: written });
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  logger.error('backup', 'Database backup failed', err);
  process.exitCode = 1;
});

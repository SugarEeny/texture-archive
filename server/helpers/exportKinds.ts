import fs from 'fs/promises';
import path from 'path';
import type { PrismaClient } from './prismaClient';
import { backupDatabase } from './dbBackup';
import { SETTINGS_FILE_NAME } from './appSettings';
import { buildTimestampedFileName } from './timestampedFileName';
import { HttpError } from './HttpError';

export interface ExportContext {
  db: PrismaClient;
  dataDir: string;
}

export interface ExportKind {
  id: string;
  mime: string;
  /**
   * 配信するファイルを **tmpDir の中に**用意し、そのパスを返す。
   *
   * ここで実ファイル（data/settings.json 等）のパスをそのまま返してはいけない。
   * 呼び出し側は配信後に tmpDir を丸ごと削除するため、本物のデータが消える。
   * コピーのコストを払ってでも「配信するものは必ず使い捨て」の不変条件を守る。
   */
  produce(tmpDir: string, ctx: ExportContext, now: Date): Promise<string>;
}

/**
 * エクスポート種目の宣言。**新しい種目はここに1エントリ足すだけで増やせる**
 * （フロントの `src/components/export/exportItems.ts` の id と 1:1 で対応させる）。
 */
const EXPORT_KINDS: readonly ExportKind[] = [
  {
    id: 'db',
    // SQLite の登録済み MIME。ブラウザに「開こう」とさせずダウンロードさせる
    mime: 'application/vnd.sqlite3',
    produce: (tmpDir, ctx, now) =>
      // VACUUM INTO なので稼働中でも WAL の未チェックポイント分まで含んだ整合スナップショットになる
      backupDatabase(ctx.db, path.join(tmpDir, buildTimestampedFileName('ta-backup', 'db', now)))
  },
  {
    id: 'settings',
    mime: 'application/json',
    produce: async (tmpDir, ctx, now) => {
      const source = path.join(ctx.dataDir, SETTINGS_FILE_NAME);
      const dest = path.join(tmpDir, buildTimestampedFileName('ta-settings', 'json', now));
      try {
        // writeAppSettings は tmp→rename のアトミック書き込みなので、読み中の破損は考えなくてよい
        await fs.copyFile(source, dest);
      } catch {
        throw new HttpError(404, '設定ファイルがまだ作成されていません');
      }
      return dest;
    }
  }
];

export function findExportKind(id: string): ExportKind | undefined {
  return EXPORT_KINDS.find((k) => k.id === id);
}

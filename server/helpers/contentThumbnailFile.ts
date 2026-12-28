import * as fs from 'fs';
import path from 'path';
import type { PrismaClient } from './prismaClient';
import { buildContentPath, buildMetaDir } from './storage';

/**
 * 作品サムネイルの実ファイル（絶対パス）を解決する。無ければ null。
 * `/media/:id/thumbnail` の配信と、タグ画像の「作品からコピー」で共有する。
 */
export async function findContentThumbnailFile(
  db: PrismaClient,
  dataDir: string,
  contentId: number
): Promise<string | null> {
  const contentPath = await buildContentPath(contentId, dataDir, db);
  const metaDir = buildMetaDir(contentPath);

  // 高速パス: 現行のサムネイル生成は常に thumbnail.webp を出力する
  // （server/helpers/thumbnail.ts 参照）ため、まず stat 1 回で確認する
  const webpPath = path.join(metaDir, 'thumbnail.webp');
  const webpExists = await fs.promises.stat(webpPath).then(
    () => true,
    () => false
  );
  if (webpExists) return webpPath;

  // フォールバック: 旧バージョンが生成した thumbnail.jpg / thumbnail.png 等
  const files = await fs.promises.readdir(metaDir).catch(() => [] as string[]);
  const thumbnailFile = files.find((f) => f.startsWith('thumbnail.'));
  return thumbnailFile ? path.join(metaDir, thumbnailFile) : null;
}

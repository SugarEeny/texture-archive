import path from 'path';
import fs from 'fs';
import { openSharp } from './openSharp';
import { toSharpInput } from './bmpToPng';
import type { PrismaClient } from './prismaClient';
import { buildContentPath, buildMetaDir, ensureDir, toDataRelativePath } from './storage';

/**
 * サムネイル画像を処理する。
 * - sharp は BMP を読めないので、先頭が 'BM' なら ffmpeg で PNG にしてから渡す（変換に失敗したら元のバッファのまま sharp に渡し、元のエラーで失敗させる）
 * - アスペクト比を保ったまま 512×512 に収まるようリサイズ（縮小のみ・拡大しない）
 * - WebP 形式・品質 75 に変換
 */
export async function processThumbnail(buffer: Buffer): Promise<Buffer> {
  return openSharp(await toSharpInput(buffer))
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();
}

/**
 * WebP バッファをコンテンツのサムネイルファイルとして書き込む。**DB は更新しない。**
 *
 * `POST /contents/:id/thumbnail`（`routes/contents/thumbnail.ts`）・`saveContentThumbnail`・
 * 採録の一括反映（`helpers/inbox/applyRow.ts`）が共有する。三者とも
 * 「.meta を掘る → 既存の thumbnail.* を消す → 新しいものを書く」は同じだが、
 * DB 更新の仕方（プレーンな update / 1 行トランザクションの一部）は呼び出し側で違うため分ける。
 * サムネイルは {contentDir}/.meta/thumbnail.webp に保存する。
 * @returns 保存した thumbnailPath（data相対パス）
 */
export async function writeContentThumbnailFile(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  webpBuffer: Buffer
): Promise<string> {
  const metaDir = await removeContentThumbnailFile(db, dataDir, contentId);
  ensureDir(metaDir);
  const destPath = path.join(metaDir, 'thumbnail.webp');
  await fs.promises.writeFile(destPath, webpBuffer);
  return toDataRelativePath(dataDir, destPath);
}

/**
 * コンテンツの `.meta/thumbnail.*` を消す（他のファイルは残す）。**DB は更新しない。**
 * 無ければ何もしない。
 * @returns サムネイルの置き場（.meta ディレクトリの絶対パス）
 */
export async function removeContentThumbnailFile(
  db: PrismaClient,
  dataDir: string,
  contentId: number
): Promise<string> {
  const contentPath = await buildContentPath(contentId, dataDir, db);
  const metaDir = buildMetaDir(contentPath);
  const existingFiles = await fs.promises.readdir(metaDir).catch(() => [] as string[]);
  for (const f of existingFiles.filter((name) => name.startsWith('thumbnail.'))) {
    await fs.promises.unlink(path.join(metaDir, f));
  }
  return metaDir;
}

/**
 * WebP バッファをコンテンツのサムネイルとして永続化し、DB の thumbnailPath を更新する。
 * @returns 保存した thumbnailPath（data相対パス）
 */
export async function saveContentThumbnail(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  webpBuffer: Buffer
): Promise<string> {
  const relPath = await writeContentThumbnailFile(db, dataDir, contentId, webpBuffer);
  await db.content.update({ where: { id: contentId }, data: { thumbnailPath: relPath } });
  return relPath;
}

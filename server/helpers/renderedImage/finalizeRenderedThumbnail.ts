/**
 * 責務: サムネ未設定の image 作品で、スロットに psd/clip（サーバー描画が要る画像）を含む場合に、
 * 先頭ページ（`isPageImageFileName` の順）から順に描画を試し、最初に描画できたものからサムネを作る
 * （finalize の最後の受け皿）。
 * 利用元: processMainSlot / processVariantSlot
 * 注意: ブラウザは psd/clip をサムネ化できないため、finalize でサーバ側が補う
 *       （PDF の表紙生成 generatePdfCover・動画の generateVideoThumbnailIfMissing と同じ扱い。
 *       失敗しても登録は止めない）。スロットに psd/clip を含まない場合（jpg のみ等）は
 *       何もしない（既存挙動を変えない）。
 */
import fs from 'fs/promises';
import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { isPageImageFileName, isRenderedImageFileName } from './renderedImageKinds';
import { readImageFileForSharp } from './readImageSource';
import { processThumbnail, writeContentThumbnailFile } from '../thumbnail';
import { logger } from '../logger';

const MODULE = 'finalizeRenderedThumbnail';

export interface GenerateRenderedThumbnailOpts {
  db: PrismaClient;
  dataDir: string;
  contentId: number;
  /** ページファイルが置かれているディレクトリ（processMainSlot/processVariantSlot の savedPath） */
  savedPath: string;
  /** 文字列ならユーザーが選んだ/既存のサムネがあるので何もしない */
  existingThumbnailPath: string | null;
  onThumbnail?: () => void;
}

async function listPageFileNames(savedPath: string): Promise<string[]> {
  const entries = await fs.readdir(savedPath, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isFile() && !e.name.startsWith('.') && isPageImageFileName(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export async function generateRenderedThumbnailIfMissing(
  opts: GenerateRenderedThumbnailOpts
): Promise<void> {
  if (opts.existingThumbnailPath) return;

  const pageNames = await listPageFileNames(opts.savedPath);
  // psd/clip を含まない（jpg のみ等）なら何もしない — 既存挙動（ブラウザ側の自動サムネ）に委ねる
  if (!pageNames.some((name) => isRenderedImageFileName(name))) return;

  opts.onThumbnail?.();
  for (const name of pageNames) {
    try {
      const { buffer } = await readImageFileForSharp(path.join(opts.savedPath, name));
      const thumbnail = await processThumbnail(buffer);
      const relPath = await writeContentThumbnailFile(
        opts.db,
        opts.dataDir,
        opts.contentId,
        thumbnail
      );
      await opts.db.content.update({
        where: { id: opts.contentId },
        data: { thumbnailPath: relPath }
      });
      return;
    } catch (err) {
      logger.warn(MODULE, 'Failed to create a thumbnail from this page, trying the next one', {
        contentId: opts.contentId,
        fileName: name,
        err
      });
    }
  }
  logger.warn(MODULE, 'Failed to create a thumbnail from any page', { contentId: opts.contentId });
}

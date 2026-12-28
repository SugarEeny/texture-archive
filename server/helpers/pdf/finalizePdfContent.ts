import type { PrismaClient } from '../prismaClient';
import * as fs from 'fs';
import * as path from 'path';
import { getPdfPageCount, getPdfPageImageSizes } from './pdfInfo';
import { pdfImageSources } from './pdfImageSources';
import { renderPdfPage } from './pdfRender';
import { persistImageMetas } from '../imageMetaCompute';
import { processThumbnail } from '../thumbnail';
import { toDataRelativePath } from '../storage';
import { logger } from '../logger';

export interface FinalizePdfOpts {
  db: PrismaClient;
  contentId: number;
  pdfFilePath: string;
  /** カバー thumbnail.webp を書き出すディレクトリ */
  thumbDir: string;
  dataDir: string;
  /** null のときカバーを生成、文字列のときスキップ */
  existingThumbnailPath: string | null;
  onAnalyzing?: () => void;
  onThumbnail?: () => void;
  buildHashProgress?: (total: number) => (done: number) => void;
}

export async function finalizePdfContent(opts: FinalizePdfOpts): Promise<void> {
  opts.onAnalyzing?.();
  const [pageCount, imageSizes] = await Promise.all([
    getPdfPageCount(opts.pdfFilePath),
    getPdfPageImageSizes(opts.pdfFilePath)
  ]);
  await opts.db.contentFile.updateMany({
    where: { contentId: opts.contentId },
    data: { length: pageCount }
  });
  const onProgress = opts.buildHashProgress?.(pageCount);
  await persistImageMetas(
    opts.db,
    opts.contentId,
    pdfImageSources(opts.pdfFilePath, pageCount, imageSizes),
    onProgress
  );
  if (!opts.existingThumbnailPath) await generatePdfCover(opts);
}

async function generatePdfCover(opts: FinalizePdfOpts): Promise<void> {
  try {
    opts.onThumbnail?.();
    const coverBuf = await renderPdfPage(opts.pdfFilePath, 1, 512);
    const thumbnail = await processThumbnail(coverBuf);
    const thumbPath = path.join(opts.thumbDir, 'thumbnail.webp');
    await fs.promises.writeFile(thumbPath, thumbnail);
    const relThumb = toDataRelativePath(opts.dataDir, thumbPath);
    await opts.db.content.update({
      where: { id: opts.contentId },
      data: { thumbnailPath: relThumb }
    });
  } catch (err) {
    logger.warn('finalizePdf', 'PDF thumbnail generation failed', {
      contentId: opts.contentId,
      err
    });
  }
}

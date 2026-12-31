import fs from 'fs';
import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { buildContentPath, buildMetaDir, ensureDir, toDataRelativePath } from '../storage';
import { processThumbnail } from '../thumbnail';
import { resolvePageLocation, isViewableContentType } from '../viewerPaging';
import { readCbzPage } from '../cbzReader';
import { renderPdfPage } from '../pdf/pdfRender';
import { HttpError } from '../HttpError';
import { readPageImage } from '../renderedImage/readImageSource';
import { isRenderedImageFileName } from '../renderedImage/renderedImageKinds';
import { withRenderedImageHttpError } from '../renderedImage/renderedImageHttp';

/** 作品の page 枚目（1 始まり）から表紙を作り、今の表紙と置き換える */
export async function setThumbnailFromPage(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  page: number
): Promise<void> {
  const content = await db.content.findUnique({
    where: { id: contentId },
    select: {
      contentTypeId: true,
      path: true,
      deletedAt: true,
      contentFiles: {
        select: { fileIndex: true, fileName: true, length: true },
        orderBy: { fileIndex: 'asc' }
      }
    }
  });
  if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');
  if (!isViewableContentType(content.contentTypeId)) {
    throw new HttpError(400, 'Unsupported content type for thumbnail');
  }

  let location;
  try {
    location = resolvePageLocation(content, page, dataDir);
  } catch (e) {
    throw new HttpError(404, (e as Error).message);
  }

  let originalBuf: Buffer;
  if (location.isPdf) {
    // PDF: pdftoppm で 512px PNG にレンダリング → processThumbnail で 512webp 化
    originalBuf = await renderPdfPage(location.absolutePath, page, 512);
  } else if (location.entryIndex !== null) {
    const result = await readCbzPage(location.absolutePath, location.entryIndex);
    originalBuf = result.buffer;
  } else if (isRenderedImageFileName(path.basename(location.absolutePath))) {
    // psd/clip は描画マスタ（webp/png）を取得してからサムネイル化する
    const result = await withRenderedImageHttpError(() => readPageImage(location));
    originalBuf = result.buffer;
  } else {
    originalBuf = await fs.promises.readFile(location.absolutePath);
  }

  const processed = await processThumbnail(originalBuf);
  const contentPath = await buildContentPath(contentId, dataDir, db);
  const metaDir = buildMetaDir(contentPath);
  ensureDir(metaDir);

  // ENOENT（ディレクトリ未作成）は空配列扱い（旧 existsSync ガードと同義）
  const existingFiles = await fs.promises.readdir(metaDir).catch(() => [] as string[]);
  for (const f of existingFiles.filter((f) => f.startsWith('thumbnail.'))) {
    await fs.promises.unlink(path.join(metaDir, f));
  }

  const destPath = path.join(metaDir, 'thumbnail.webp');
  await fs.promises.writeFile(destPath, processed);
  const relPath = toDataRelativePath(dataDir, destPath);
  await db.content.update({ where: { id: contentId }, data: { thumbnailPath: relPath } });
}

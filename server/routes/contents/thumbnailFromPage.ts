import { Router } from 'express';
import express from 'express';
import fs from 'fs';
import path from 'path';
import type { PrismaClient } from '../../helpers/prismaClient';
import {
  buildContentPath,
  buildMetaDir,
  ensureDir,
  toDataRelativePath
} from '../../helpers/storage';
import { processThumbnail } from '../../helpers/thumbnail';
import { resolvePageLocation, isViewableContentType } from '../../helpers/viewerPaging';
import { readCbzPage } from '../../helpers/cbzReader';
import { renderPdfPage } from '../../helpers/pdf/pdfRender';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { readPageImage } from '../../helpers/renderedImage/readImageSource';
import { isRenderedImageFileName } from '../../helpers/renderedImage/renderedImageKinds';
import { withRenderedImageHttpError } from '../../helpers/renderedImage/renderedImageHttp';

export function createContentsThumbnailFromPageRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.post(
    '/contents/:id/thumbnail/from-page',
    express.json(),
    asyncHandler(async (req, res) => {
      const contentId = parseInt(req.params.id as string, 10);
      if (Number.isNaN(contentId)) throw new HttpError(400, 'Invalid id');
      const page = req.body?.page;
      if (!Number.isInteger(page) || page < 1)
        throw new HttpError(400, 'page must be a positive integer');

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

      res.json({ success: true, thumbnailUrl: `/api/media/${contentId}/thumbnail` });
    })
  );

  return router;
}

import { Router } from 'express';
import { rawImageBody } from '../../helpers/rawImageBody';
import type { PrismaClient } from '../../helpers/prismaClient';
import {
  processThumbnail,
  removeContentThumbnailFile,
  writeContentThumbnailFile
} from '../../helpers/thumbnail';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';

export function createContentsThumbnailRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.post(
    '/contents/:id/thumbnail',
    rawImageBody(),
    asyncHandler(async (req, res) => {
      const contentId = parseInt(req.params.id as string, 10);

      if (!req.body || req.body.length === 0) {
        throw new HttpError(400, 'No file provided');
      }

      const exists = await db.content.findUnique({
        where: { id: contentId },
        select: { id: true }
      });
      if (!exists) {
        throw new HttpError(404, 'Content not found');
      }

      const processed = await processThumbnail(req.body);
      const relPath = await writeContentThumbnailFile(db, dataDir, contentId, processed);
      await db.content.update({ where: { id: contentId }, data: { thumbnailPath: relPath } });

      res.json({ success: true, thumbnailUrl: `/api/media/${contentId}/thumbnail` });
    })
  );

  // 編集画面の「サムネイルを削除」。無くても 200（冪等）
  router.delete(
    '/contents/:id/thumbnail',
    asyncHandler(async (req, res) => {
      const contentId = parseInt(req.params.id as string, 10);
      const exists = await db.content.findUnique({
        where: { id: contentId },
        select: { id: true }
      });
      if (!exists) {
        throw new HttpError(404, 'Content not found');
      }

      await removeContentThumbnailFile(db, dataDir, contentId);
      await db.content.update({ where: { id: contentId }, data: { thumbnailPath: null } });

      res.json({ success: true });
    })
  );

  return router;
}

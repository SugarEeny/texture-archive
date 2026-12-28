import { Router } from 'express';
import express from 'express';
import fs from 'fs';
import type { PrismaClient } from '../../helpers/prismaClient';
import { saveContentThumbnail } from '../../helpers/thumbnail';
import { resolveFrameThumbnail } from '../../helpers/video/frameThumbnail';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';

export function createContentsThumbnailFromFrameRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.post(
    '/contents/:id/thumbnail/from-frame',
    express.json(),
    asyncHandler(async (req, res) => {
      const contentId = parseInt(req.params.id as string, 10);
      if (Number.isNaN(contentId)) throw new HttpError(400, 'Invalid id');

      const { fileIndex, ms } = req.body ?? {};
      if (!Number.isInteger(fileIndex) || fileIndex < 0)
        throw new HttpError(400, 'fileIndex must be a non-negative integer');
      if (!Number.isInteger(ms) || ms < 0)
        throw new HttpError(400, 'ms must be a non-negative integer');

      const content = await db.content.findUnique({
        where: { id: contentId },
        select: { contentTypeId: true, deletedAt: true }
      });
      if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');
      if (content.contentTypeId !== 'video')
        throw new HttpError(400, 'Unsupported content type for frame thumbnail');

      // フレームキャッシュ（.frame-thumbs）から webp を取得する。キャッシュミス時は ffmpeg で抽出。
      const cachePath = await resolveFrameThumbnail(db, dataDir, contentId, fileIndex, ms);
      const webpBuffer = await fs.promises.readFile(cachePath);
      const relPath = await saveContentThumbnail(db, dataDir, contentId, webpBuffer);

      res.json({
        success: true,
        thumbnailUrl: `/api/media/${contentId}/thumbnail`,
        thumbnailPath: relPath
      });
    })
  );

  return router;
}

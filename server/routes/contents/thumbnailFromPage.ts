import { Router } from 'express';
import express from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { setThumbnailFromPage } from '../../helpers/contents/setThumbnailFromPage';
import { HttpError } from '../../helpers/HttpError';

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

      await setThumbnailFromPage(db, dataDir, contentId, page);
      res.json({ success: true, thumbnailUrl: `/api/media/${contentId}/thumbnail` });
    })
  );

  return router;
}

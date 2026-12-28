import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { readAppSettings } from '../../helpers/appSettings';
import { resolveCompletionLists } from '../../helpers/resolveCompletionLists';
import { requireScope } from '../../middleware/accessScope';

export function createContentsCompletionListsRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/contents/:id/completion-lists',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      const exists = await db.content.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw new HttpError(404, 'Content not found');

      const { completionLists } = await readAppSettings(dataDir);
      const lists = await resolveCompletionLists(db, id, completionLists, requireScope(req));
      res.json({ lists });
    })
  );

  return router;
}

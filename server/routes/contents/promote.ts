import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { applyPromote } from '../../helpers/contents/promote/applyPromote';

/**
 * 本体とバリアントの入れ替え。`:id` が新しい本体になるバリアント、ボディは空。
 *
 * 認可はミドルウェアに任せる（視聴制限 = 単品ガード / 書き込み = writeGuard 既定の admin 限定）。
 * 検証（400 / 404 / 409）と順序は applyPromote の中。
 */
export function createContentsPromoteRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.post(
    '/contents/:id/promote',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw new HttpError(400, '不正な作品 ID です');
      res.json(await applyPromote(db, dataDir, id));
    })
  );

  return router;
}

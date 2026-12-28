import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { applyKindChange } from '../../helpers/contents/kindChange/applyKindChange';
import { kindChangeSchema } from './kindChangeSchema';

/**
 * 作品の種類（購入 / サブスク / SNS）の付け替え。応答は { id, platformType }。
 *
 * 認可はミドルウェアに任せる（視聴制限 = 単品ガード / 書き込み = writeGuard 既定の admin 限定）。
 * 検証（400 / 404 / 409）と順序は applyKindChange の中。
 */
export function createContentsKindChangeRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.post(
    '/contents/:id/kind',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw new HttpError(400, '不正な作品 ID です');
      const parsed = kindChangeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message ?? '入力内容に不備があります');
      }
      res.json(await applyKindChange(db, dataDir, id, parsed.data));
    })
  );

  return router;
}

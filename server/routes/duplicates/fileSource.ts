import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { applyFileSource } from '../../helpers/duplicates/applyFileSource';
import { previewFileSource } from '../../helpers/duplicates/previewFileSource';
import { HttpError } from '../../helpers/HttpError';
import type { PrismaClient } from '../../helpers/prismaClient';
import { fileSourceApplySchema, fileSourcePreviewSchema } from './duplicatesDto';

/**
 * 実体を片方に寄せる操作。
 *
 * **下見と本実行でエンドポイントを分ける**（dryRun フラグにしない）。フラグ方式は
 * 付け忘れが即データ破壊になり、この操作には undo が無い。両方が同じ検証と
 * 同じ集計を通るので「下見で見た件数」と「実際に動いた件数」が食い違わない。
 */
export function createDuplicateFileSourceRouter(db: PrismaClient, dataDir: string): Router {
  const router = Router();

  router.post(
    '/duplicates/file-source/preview',
    asyncHandler(async (req, res) => {
      const parsed = fileSourcePreviewSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
      }
      res.json(await previewFileSource(db, parsed.data));
    })
  );

  router.post(
    '/duplicates/file-source',
    asyncHandler(async (req, res) => {
      const parsed = fileSourceApplySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
      }
      res.json(await applyFileSource(db, dataDir, parsed.data));
    })
  );

  return router;
}

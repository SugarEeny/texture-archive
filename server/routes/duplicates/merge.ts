import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { applyMerge } from '../../helpers/duplicates/applyMerge';
import { previewMerge } from '../../helpers/duplicates/previewMerge';
import { HttpError } from '../../helpers/HttpError';
import { assertNotUploading } from '../../helpers/uploadTasks/uploadingGuard';
import type { PrismaClient } from '../../helpers/prismaClient';
import { mergeApplySchema, mergePreviewSchema } from './duplicatesDto';

/**
 * 2 作品を 1 件にまとめる操作。消える側は完全に削除される。
 *
 * 下見と本実行でエンドポイントを分けるのは file-source と同じ理由。
 * こちらは作品そのものが消えるぶん、下見で「何が移り、何が消えるか」を
 * 件数で見せることの重みが大きい。
 */
export function createDuplicateMergeRouter(db: PrismaClient, dataDir: string): Router {
  const router = Router();

  router.post(
    '/duplicates/merge/preview',
    asyncHandler(async (req, res) => {
      const parsed = mergePreviewSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
      }
      res.json(await previewMerge(db, parsed.data));
    })
  );

  router.post(
    '/duplicates/merge',
    asyncHandler(async (req, res) => {
      const parsed = mergeApplySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
      }
      // 消える側がアップロード中なら止める（ゴミ箱移動・完全削除と同じガード）
      await assertNotUploading(db, [parsed.data.dropId]);
      res.json(await applyMerge(db, dataDir, parsed.data));
    })
  );

  return router;
}

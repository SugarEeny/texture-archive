import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { z } from 'zod';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { isContentProcessing } from '../../helpers/isContentProcessing';
import { contentUpdateSchema, type ContentUpdateBody } from './updateSchema';
import { applyContentUpdate } from '../../helpers/contents/applyContentUpdate';
import {
  parseRelationBody,
  relationChangesSchema,
  type RelationChanges
} from '../../helpers/contentRelations/relationSchema';
import { applyRelationChanges } from '../../helpers/contentRelations/relationWrite';
import { invalidateContentRating } from '../../middleware/accessScope';
import { invalidateTitleIndexCache } from '../../helpers/titleCarryover/titleIndexCache';

/**
 * 作品の更新口。**書き込みの実体は `helpers/contents/applyContentUpdate.ts`** にあり、
 * ここは HTTP の関心（形の検証・アップロード中ガード・応答）だけを持つ。
 * 採録の一括反映が同じ実体を呼ぶので、副作用（NFC 正規化・マスタ解決・キャッシュ破棄）が
 * 経路によって食い違わない
 */

/**
 * 本体の更新と関連付けの差分を 1 つのトランザクションで書く（関連付けだけ失敗して半端に残さない）。
 */
async function updateWithRelations(
  db: PrismaClient,
  id: number,
  updates: ContentUpdateBody,
  changes: RelationChanges
): Promise<void> {
  await db.$transaction(async (tx) => {
    await applyContentUpdate(tx, id, updates);
    await applyRelationChanges(tx, id, changes);
  });
  // applyContentUpdate 内の無効化はコミット前なので、その間に古い値で作り直されうる。もう一度捨てる
  const family = await db.content.findMany({
    where: { OR: [{ id }, { parentContentId: id }] },
    select: { id: true }
  });
  for (const member of family) invalidateContentRating(member.id);
  invalidateTitleIndexCache();
}

export function createContentsUpdateRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.put(
    '/contents/:id',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);

      let updates: ContentUpdateBody;
      try {
        updates = contentUpdateSchema.parse(req.body);
      } catch (e) {
        if (e instanceof z.ZodError) throw new HttpError(400, '入力内容に不備があります');
        throw e;
      }

      const changes =
        req.body?.relationChanges === undefined
          ? null
          : parseRelationBody(relationChangesSchema, req.body.relationChanges);

      if (await isContentProcessing(dataDir, id)) {
        throw new HttpError(409, '作品がアップロード中です。完了するまで編集できません。');
      }

      if (changes === null) await applyContentUpdate(db, id, updates);
      else await updateWithRelations(db, id, updates, changes);

      res.json({ success: true });
    })
  );

  return router;
}

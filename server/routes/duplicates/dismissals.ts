import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { loadPairBriefs } from '../../helpers/duplicates/loadPairBriefs';
import { HttpError } from '../../helpers/HttpError';
import type { PrismaClient } from '../../helpers/prismaClient';
import { dismissalBodySchema, normalizePair } from './duplicatesDto';

/**
 * 「このペアは重複ではない」という人の判断の記録。
 *
 * スキャン結果そのものは保存しない（作品を編集・削除すると陳腐化するため）。
 * 保存するのはこの判断だけで、次のスキャンから候補を外す。
 */
export function createDuplicateDismissalsRouter(db: PrismaClient): Router {
  const router = Router();

  router.get(
    '/duplicates/dismissals',
    asyncHandler(async (_req, res) => {
      const rows = await db.duplicateDismissal.findMany({ orderBy: { dismissedAt: 'desc' } });
      const briefs = await loadPairBriefs(db, [
        ...new Set(rows.flatMap((r) => [r.contentIdA, r.contentIdB]))
      ]);
      const items = rows.flatMap((r) => {
        const a = briefs.get(r.contentIdA);
        const b = briefs.get(r.contentIdB);
        if (a === undefined || b === undefined) return [];
        return [{ a, b, dismissedAt: r.dismissedAt }];
      });
      res.json({ dismissals: items });
    })
  );

  router.post(
    '/duplicates/dismissals',
    asyncHandler(async (req, res) => {
      const parsed = dismissalBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
      }
      const { contentIdA, contentIdB } = normalizePair(
        parsed.data.contentIdA,
        parsed.data.contentIdB
      );
      if (contentIdA === contentIdB) throw new HttpError(400, '同じ作品は指定できません');

      const found = await db.content.count({ where: { id: { in: [contentIdA, contentIdB] } } });
      if (found !== 2) throw new HttpError(404, '作品が見つかりません');

      const row = await db.duplicateDismissal.upsert({
        where: { contentIdA_contentIdB: { contentIdA, contentIdB } },
        create: { contentIdA, contentIdB },
        update: {}
      });
      res.json({
        contentIdA: row.contentIdA,
        contentIdB: row.contentIdB,
        dismissedAt: row.dismissedAt
      });
    })
  );

  router.delete(
    '/duplicates/dismissals/:aId/:bId',
    asyncHandler(async (req, res) => {
      const { contentIdA, contentIdB } = normalizePair(
        Number(req.params.aId),
        Number(req.params.bId)
      );
      if (!Number.isInteger(contentIdA) || !Number.isInteger(contentIdB)) {
        throw new HttpError(400, 'id が不正です');
      }
      const result = await db.duplicateDismissal.deleteMany({ where: { contentIdA, contentIdB } });
      if (result.count === 0) throw new HttpError(404, '却下の記録が見つかりません');
      res.json({ success: true });
    })
  );

  return router;
}

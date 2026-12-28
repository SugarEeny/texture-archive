import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { requireScope } from '../middleware/accessScope';
import { isContentVisible } from '../helpers/contentScope';
import { buildTitleStem } from '../helpers/titleCarryover/titleStem';
import { getTitleIndex } from '../helpers/titleCarryover/titleIndexCache';
import { rankCandidates, DEFAULT_LIMIT } from '../helpers/titleCarryover/rankCandidates';
import { loadCarryoverValues } from '../helpers/titleCarryover/loadCarryoverValues';

/** これ未満の長さでは候補が絞れないので走査しない */
const MIN_QUERY_LENGTH = 2;

/**
 * 入力中のタイトルに似た既存作品を返す。フォーム値の引き継ぎ元を選ばせるための候補。
 *
 * **`/contents/` 配下に置かない**。`server/index.ts` が `/api/contents/:id` に単品ガードを
 * 貼っており、`:id='carryover-candidates'` として捕まってしまう。`search-suggestions` /
 * `series-suggestions` と同じトップレベルのサジェスト族に揃える。
 */
export function createCarryoverCandidatesRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/carryover-candidates',
    asyncHandler(async (req, res) => {
      const title = typeof req.query.title === 'string' ? req.query.title : '';
      const limit = parseLimit(req.query.limit);
      const stem = buildTitleStem(title);

      if (title.trim().length < MIN_QUERY_LENGTH || stem === '') {
        res.json({ candidates: [] });
        return;
      }

      const scope = requireScope(req);
      const index = await getTitleIndex(db);
      // 索引は全ユーザー共有なので、視聴制限はここで（＝リクエストごとに）適用する
      const visible = index.rows.filter((row) => isContentVisible(scope, row.maturityRatingId));
      const ranked = rankCandidates(stem, visible, limit);
      if (ranked.length === 0) {
        res.json({ candidates: [] });
        return;
      }

      // 引き継ぐ値は索引に載せず都度引く（古いタグを引き継がせないため）
      const values = await loadCarryoverValues(
        db,
        ranked.map((row) => row.id),
        scope
      );
      const byId = new Map(index.rows.map((row) => [row.id, row]));

      const candidates = ranked.flatMap((row) => {
        const source = byId.get(row.id);
        const value = values.get(row.id);
        if (!source || !value) return [];
        return [
          {
            contentId: row.id,
            title: source.title,
            thumbnailUrl: source.thumbnailPath ? `/api/media/${row.id}/thumbnail` : null,
            score: row.score,
            values: value
          }
        ];
      });

      res.json({ candidates });
    })
  );

  return router;
}

/** 不正値は既定値に丸める。上限のクランプは rankCandidates 側が持つ */
function parseLimit(raw: unknown): number {
  const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) ? parsed : DEFAULT_LIMIT;
}

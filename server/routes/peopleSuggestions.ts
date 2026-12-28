import { Router } from 'express';
import { Prisma } from '../helpers/prismaClient';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import {
  aggregateCreatorUsage,
  aggregatePublisherUsage,
  toCountsResponse,
  type UsageCountContent
} from '../helpers/entityOverview';
import { withMaturity } from '../helpers/contentScope';
import { requireScope } from '../middleware/accessScope';

// creators.ts / publishers.ts / series.ts と同じ形（aliases: { select: { name }, orderBy }）。
// include で1回のクエリにまとめて引く（行ごとに問い合わせる N+1 にしない）
const ALIAS_SELECT = { aliases: { select: { name: true }, orderBy: { name: 'asc' as const } } };

// 件数の母集合は creators/publishers の overview と**完全に同一**にする
// （一覧基準: バリアント子・削除済みを除外し、視聴制限を掛ける）。
// ここがずれると候補に出る件数と一覧のサムネ枚数が食い違う
const USAGE_CONTENT_SELECT = {
  contentTypeId: true,
  contentCreatorAssignments: { select: { creatorId: true } },
  contentSubscription: { select: { authorId: true } },
  contentSocialMedia: { select: { authorId: true } },
  contentPurchase: { select: { publisherId: true, authorId: true } }
} satisfies Prisma.ContentSelect;

function toUsageContent(
  c: Prisma.ContentGetPayload<{ select: typeof USAGE_CONTENT_SELECT }>
): UsageCountContent {
  return {
    contentTypeId: c.contentTypeId,
    creatorAssignments: c.contentCreatorAssignments,
    subscriptionAuthorId: c.contentSubscription?.authorId ?? null,
    socialMediaAuthorId: c.contentSocialMedia?.authorId ?? null,
    purchaseAuthorId: c.contentPurchase?.authorId ?? null,
    publisherId: c.contentPurchase?.publisherId ?? null
  };
}

/**
 * 候補サジェスト（作品登録フォームの作家 / パブリッシャー入力）のランキング用データ。
 *
 * overview との違いは2点:
 *   - **作品0件の人も返す**（登録直後の人を候補から落とさないため）
 *   - **`distinct` を使わない**ので同名別人が別 id でそれぞれ返る
 *     （`master-data` の `distinct: ['name']` とは別契約。候補は人を選ぶ UI なので束ねない）
 *
 * 並び順はサーバでは決めない — 入力文字列との一致度と使用件数を見てクライアント側の
 * 純粋関数が並べ替える。ここでの name 昇順は結果を安定させるためだけのもの。
 */
export function createPeopleSuggestionsRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/people-suggestions',
    asyncHandler(async (req, res) => {
      const [creators, publishers, contents] = await Promise.all([
        db.creator.findMany({ orderBy: { name: 'asc' }, include: ALIAS_SELECT }),
        db.publisher.findMany({ orderBy: { name: 'asc' }, include: ALIAS_SELECT }),
        db.content.findMany({
          where: withMaturity({ parentContentId: null, deletedAt: null }, requireScope(req)),
          select: USAGE_CONTENT_SELECT
        })
      ]);

      const usageContents = contents.map(toUsageContent);
      const creatorUsage = aggregateCreatorUsage(usageContents);
      const publisherUsage = aggregatePublisherUsage(usageContents);

      res.json({
        creators: creators.map((c) => ({
          id: c.id,
          name: c.name,
          distinguishingText: c.distinguishingText,
          iconPath: c.iconPath,
          // 候補の共通形に合わせて必ず載せる。絵は iconPath 由来なので人物側は常に null
          // （代表画像を持つのはシリーズだけ。optional にすると載せ忘れが型で拾えない）
          imageUrl: null,
          aliases: c.aliases.map((a) => a.name),
          ...toCountsResponse(creatorUsage.get(c.id))
        })),
        // パブリッシャーは識別テキストを持たないため null 固定（候補行の描画を creator と共用する）
        publishers: publishers.map((p) => ({
          id: p.id,
          name: p.name,
          distinguishingText: null,
          nameReading: p.nameReading,
          iconPath: p.iconPath,
          imageUrl: null,
          aliases: p.aliases.map((a) => a.name),
          ...toCountsResponse(publisherUsage.get(p.id))
        }))
      });
    })
  );

  return router;
}

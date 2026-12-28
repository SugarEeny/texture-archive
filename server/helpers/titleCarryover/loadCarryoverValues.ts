import type { PrismaClient } from '../prismaClient';
import { withMaturity, type AccessScope } from '../contentScope';
import { assignmentVisibleWhere, isTagVisible } from '../tagScope';

/**
 * 「タイトルが似た既存作品から引き継げる値」の DTO。
 *
 * ここに載せるのは**巻が変わっても共通する項目だけ**。
 * タイトル・巻数・評価・リリース日・外部ID・URL・価格・ファイルは巻ごとに違うので含めない。
 */
export interface CarryoverValuesDto {
  creators: { id: number; name: string; roleId: string }[];
  tags: { id: number; name: string; primaryParentTitle: string | null }[];
  seriesName: string | null;
  /** 買い切り作品のみ。定期購読 / SNS では null */
  publisher: { id: number; name: string } | null;
  /** 定期購読 / SNS のみ。買い切りでは null */
  author: { id: number; name: string } | null;
  contentTypeId: string;
  maturityRatingId: string | null;
  platform: { id: number; type: string } | null;
}

/**
 * 候補に選ばれた作品の値だけを引く。
 *
 * 値は**キャッシュしない**（索引側は title / stem だけを持つ）。直前にタグやクレジットを
 * 編集した作品が古い値のまま引き継がれる事故を避けるため、毎回 DB から読む。
 * 上位数件しか渡らないので件数は常に小さい。
 *
 * `withMaturity` を通すのは二重の防御。呼び出し側が索引の行で既に絞っていても、
 * ここでも閉じておけば「集合を返す GET は必ず制限を通す」規約が経路単位で成立する。
 */
export async function loadCarryoverValues(
  db: PrismaClient,
  ids: readonly number[],
  scope: AccessScope
): Promise<Map<number, CarryoverValuesDto>> {
  if (ids.length === 0) return new Map();

  const rows = await db.content.findMany({
    where: withMaturity({ id: { in: [...ids] } }, scope),
    select: {
      id: true,
      contentTypeId: true,
      maturityRatingId: true,
      platform: { select: { id: true, type: true } },
      series: { select: { title: true } },
      contentPurchase: {
        select: {
          publisher: { select: { id: true, name: true } },
          author: { select: { id: true, name: true } }
        }
      },
      contentSubscription: { select: { author: { select: { id: true, name: true } } } },
      contentSocialMedia: { select: { author: { select: { id: true, name: true } } } },
      contentCreatorAssignments: {
        select: { creatorTypeId: true, creator: { select: { id: true, name: true } } }
      },
      contentTagAssignments: {
        where: assignmentVisibleWhere(scope),
        select: {
          tag: {
            select: {
              id: true,
              title: true,
              primaryParent: { select: { title: true, adult: true } }
            }
          }
        }
      }
    }
  });

  const map = new Map<number, CarryoverValuesDto>();
  for (const row of rows) {
    const author =
      row.contentPurchase?.author ??
      row.contentSubscription?.author ??
      row.contentSocialMedia?.author ??
      null;
    map.set(row.id, {
      creators: row.contentCreatorAssignments.map((a) => ({
        id: a.creator.id,
        name: a.creator.name,
        roleId: a.creatorTypeId
      })),
      tags: row.contentTagAssignments.map((a) => ({
        id: a.tag.id,
        name: a.tag.title,
        // 見えない（R18 の）主たる親の名前は伏せる
        primaryParentTitle:
          a.tag.primaryParent && isTagVisible(scope, a.tag.primaryParent.adult)
            ? a.tag.primaryParent.title
            : null
      })),
      seriesName: row.series?.title ?? null,
      publisher: row.contentPurchase?.publisher ?? null,
      author,
      contentTypeId: row.contentTypeId,
      maturityRatingId: row.maturityRatingId,
      platform: row.platform ? { id: row.platform.id, type: row.platform.type } : null
    });
  }
  return map;
}

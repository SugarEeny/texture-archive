import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { withMaturity, type AccessScope } from '../../helpers/contentScope';
import { aggregateTagOverview } from '../../helpers/entityOverview';
import { isTagVisible, tagVisibleWhere } from '../../helpers/tagScope';
import { requireScope } from '../../middleware/accessScope';

/** 一覧基準（バリアント子・削除済みを除外）。overview / profile / 候補で共通 */
const LIST_BASE = { parentContentId: null, deletedAt: null } as const;

const thumbnailUrlOf = (id: number, thumbnailPath: string | null) =>
  thumbnailPath ? `/api/media/${id}/thumbnail` : null;

/** 消えたタグ id の引き継ぎ先（TagRedirect）。記録が無ければ null。引き継ぎ先は title 順 */
async function loadRedirect(
  db: PrismaClient,
  fromTagId: number,
  scope: AccessScope
): Promise<{ fromTitle: string; to: { id: number; title: string }[] } | null> {
  const rows = await db.tagRedirect.findMany({
    where: { fromTagId, toTag: tagVisibleWhere(scope) },
    select: { fromTitle: true, toTag: { select: { id: true, title: true } } }
  });
  if (rows.length === 0) return null;
  const to = rows.map((r) => r.toTag).sort((a, b) => a.title.localeCompare(b.title, 'ja'));
  return { fromTitle: rows[0].fromTitle, to };
}

/**
 * タグ一覧ページ（overview）・個別ページ（profile）・画像候補（icon-candidates）。
 * 作品数・代表サムネ・候補は withMaturity で視聴制限を掛ける（画像そのものは対象外）。
 * crud より**先に** `router.use` すること（`/tags/overview` が `/tags/:id` に飲まれないため）。
 */
export function createTagsCatalogRouter(db: PrismaClient) {
  const router = Router();

  async function requireTagId(raw: unknown, scope: AccessScope): Promise<number> {
    const id = Number(raw);
    // 見えない（R18 の）タグは存在しないのと同じ 404 にする
    const tag = Number.isInteger(id)
      ? await db.tag.findFirst({ where: { id, ...tagVisibleWhere(scope) }, select: { id: true } })
      : null;
    if (!tag) throw new HttpError(404, 'タグが見つかりません');
    return id;
  }

  router.get(
    '/tags/overview',
    asyncHandler(async (req, res) => {
      const [tags, contents] = await Promise.all([
        db.tag.findMany({
          where: tagVisibleWhere(requireScope(req)),
          orderBy: { title: 'asc' },
          select: { id: true, title: true, categoryId: true, iconPath: true, adult: true }
        }),
        // 全作品 × 付与を 1 回で読み、Map に集約する（タグごとの N+1 を避ける）
        db.content.findMany({
          where: withMaturity({ ...LIST_BASE }, requireScope(req)),
          orderBy: { id: 'desc' },
          select: {
            id: true,
            contentTypeId: true,
            thumbnailPath: true,
            maturityRatingId: true,
            contentTagAssignments: { select: { tagId: true } }
          }
        })
      ]);

      const aggregate = aggregateTagOverview(
        contents.map((c) => ({
          id: c.id,
          contentTypeId: c.contentTypeId,
          thumbnailUrl: thumbnailUrlOf(c.id, c.thumbnailPath),
          maturityRatingId: c.maturityRatingId,
          tagIds: c.contentTagAssignments.map((a) => a.tagId)
        }))
      );

      res.json(
        tags.flatMap((t) => {
          const agg = aggregate.get(t.id);
          if (!agg) return [];
          return [{ ...t, contentCount: agg.contentCount, thumbnails: agg.thumbnails }];
        })
      );
    })
  );

  router.get(
    '/tags/:id/profile',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw new HttpError(404, 'タグが見つかりません');
      const scope = requireScope(req);
      const [tag, totalCount] = await Promise.all([
        db.tag.findUnique({
          where: { id },
          select: {
            id: true,
            title: true,
            categoryId: true,
            iconPath: true,
            adult: true,
            primaryParentId: true,
            parents: { select: { parent: { select: { id: true, title: true, adult: true } } } },
            aliases: { select: { name: true }, orderBy: { name: 'asc' } }
          }
        }),
        db.content.count({
          where: withMaturity(
            { ...LIST_BASE, contentTagAssignments: { some: { tagId: id } } },
            requireScope(req)
          )
        })
      ]);
      // 見えないタグは存在しないのと同じ 404（redirect も付けない）
      if (tag && !isTagVisible(scope, tag.adult)) throw new HttpError(404, 'タグが見つかりません');
      if (!tag) {
        // 統合・分割で消えたタグなら、古い URL を辿れるよう引き継ぎ先を添える（記録は登録時に畳んであるので 1 ホップ）
        const redirect = await loadRedirect(db, id, scope);
        throw new HttpError(404, 'タグが見つかりません', redirect ? { redirect } : undefined);
      }

      // 主の親を先頭に、残りの親は title 順
      const parents = tag.parents
        .filter((r) => isTagVisible(scope, r.parent.adult))
        .map(({ parent: { id, title } }) => ({ id, title }))
        .sort(
          (a, b) =>
            Number(b.id === tag.primaryParentId) - Number(a.id === tag.primaryParentId) ||
            a.title.localeCompare(b.title, 'ja')
        );

      res.json({
        id: tag.id,
        title: tag.title,
        categoryId: tag.categoryId,
        iconPath: tag.iconPath,
        adult: tag.adult,
        totalCount,
        parents,
        aliases: tag.aliases.map((a) => a.name)
      });
    })
  );

  // 「作品から選ぶ」ダイアログ用。サムネの有無はここでは見ない（無ければ thumbnailUrl が null）
  router.get(
    '/tags/:id/icon-candidates',
    asyncHandler(async (req, res) => {
      const id = await requireTagId(req.params.id, requireScope(req));
      const contents = await db.content.findMany({
        where: withMaturity(
          { ...LIST_BASE, contentTagAssignments: { some: { tagId: id } } },
          requireScope(req)
        ),
        orderBy: { id: 'desc' },
        select: { id: true, title: true, contentTypeId: true, thumbnailPath: true }
      });
      res.json({
        total: contents.length,
        items: contents.map((c) => ({
          contentId: c.id,
          title: c.title,
          contentTypeId: c.contentTypeId,
          thumbnailUrl: thumbnailUrlOf(c.id, c.thumbnailPath)
        }))
      });
    })
  );

  return router;
}

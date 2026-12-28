import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { formatContentItem } from '../../helpers/contentMapper';
import { contentListInclude } from '../../helpers/contentIncludes';
import { buildContentsWhere } from '../../helpers/filterBuilder';
import { parseSortParam, isListOrderSort } from '../../helpers/sortBuilder';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { requireUserId, isAdminRequest } from '../../helpers/requestUser';
import { withMaturity } from '../../helpers/contentScope';
import { canSeeAdultTags } from '../../helpers/tagScope';
import { requireScope } from '../../middleware/accessScope';
import { fetchContentsInListOrder } from './listByListOrder';
import { resolveListId, resolveSavedFilterRefs } from './listQuery';

/**
 * ゴミ箱一覧（`trash=true`）は admin 限定。
 *
 * ゴミ箱に出せる操作（復元 / 完全削除）は writeGuard により admin 限定だが、
 * **一覧の GET は writeGuard を素通りする**。ここで塞がないと非 admin が
 * URL 直打ちで削除済み一覧を覗ける（サイドバーの導線を隠すだけでは防御にならない）。
 *
 * 静かに通常一覧へ縮退させず 403 にするのは、「ゴミ箱を開いたのに生きている作品が並ぶ」
 * という誤解を避けるため。価格フィルタ（canSeePurchase）は条件の一部なので無視でよいが、
 * trash は一覧の対象集合そのものを切り替えるので黙って別物を返すべきではない。
 */
function assertTrashReadable(req: Parameters<typeof isAdminRequest>[0]): void {
  // クエリ文字列なので 'true' だけを見る（buildContentsWhere は内部呼び出し用に
  // boolean も受けるが、HTTP 経由でここへ届くのは常に文字列）
  if (req.query.trash === 'true' && !isAdminRequest(req)) {
    throw new HttpError(403, 'Forbidden');
  }
}

export function createContentsListRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/contents/count',
    asyncHandler(async (req, res) => {
      assertTrashReadable(req);
      const userId = requireUserId(req);
      const query = req.query as Record<string, unknown>;
      // リストの閲覧可否判定とタグ展開は互いに独立なので並列に投げる
      const scope = requireScope(req);
      const [, tagGroups] = await Promise.all([
        resolveListId(db, req, userId),
        resolveSavedFilterRefs(db, query, scope)
      ]);
      const where = withMaturity(
        buildContentsWhere(query, userId, isAdminRequest(req), tagGroups),
        scope
      );
      const count = await db.content.count({ where });
      res.json({ count });
    })
  );

  router.get(
    '/contents',
    asyncHandler(async (req, res) => {
      assertTrashReadable(req);
      const { page = '1', pageSize = '20' } = req.query;
      const userId = requireUserId(req);
      const scope = requireScope(req);
      const query = req.query as Record<string, unknown>;
      const [listId, tagGroups] = await Promise.all([
        resolveListId(db, req, userId),
        resolveSavedFilterRefs(db, query, scope)
      ]);
      // 制限条件は必ず where.AND へ積む（Object.assign だとユーザー指定の mr に負ける）
      const where = withMaturity(
        buildContentsWhere(query, userId, isAdminRequest(req), tagGroups),
        scope
      );

      const sortParam = (req.query.sort as string) || '';
      const pageNum = parseInt(page as string, 10);
      const pageSizeNum = parseInt(pageSize as string, 10);

      // 「リスト追加順」だけは Content.orderBy で表現できないので逆向きクエリへ分岐する
      // （listOrder は list 指定時のみ意味を持つ。未指定なら通常経路の既定ソートへ落ちる）
      const sortOrder = isListOrderSort(sortParam);
      const listOrder = listId !== null && sortOrder ? { listId, order: sortOrder.order } : null;

      const { totalCount, contents } = listOrder
        ? await fetchContentsInListOrder(db, {
            listId: listOrder.listId,
            where,
            order: listOrder.order,
            page: pageNum,
            pageSize: pageSizeNum,
            userId,
            scope
          })
        : await (async () => {
            // 件数取得と一覧取得は独立しているため並列実行する
            const [count, products] = await Promise.all([
              db.content.count({ where }),
              db.content.findMany({
                where,
                include: contentListInclude(userId, scope),
                orderBy: parseSortParam(sortParam),
                skip: (pageNum - 1) * pageSizeNum,
                take: pageSizeNum
              })
            ]);
            return { totalCount: count, contents: products };
          })();

      // 関数参照で渡すと index が第2引数に入ってしまうのでアロー関数で包む
      const canSeePurchase = isAdminRequest(req);
      const items = contents.map((p) =>
        formatContentItem(p, canSeePurchase, canSeeAdultTags(scope))
      );

      res.json({
        items,
        totalCount,
        page: pageNum,
        pageSize: pageSizeNum,
        totalPages: Math.ceil(totalCount / pageSizeNum)
      });
    })
  );

  return router;
}

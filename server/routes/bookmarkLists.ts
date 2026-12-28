import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { requireUserId } from '../helpers/requestUser';
import { requireScope } from '../middleware/accessScope';
import {
  BOOKMARK_LIST_SELECT,
  sharedBookmarkListSelect,
  parseBookmarkListIdParam,
  requireWritableBookmarkList
} from '../helpers/bookmarkListAccess';
import {
  createBookmarkListSchema,
  patchBookmarkListSchema,
  reorderBookmarkListsSchema,
  parseBookmarkListInput,
  toBookmarkListDto
} from './bookmarkListsDto';

/**
 * ブックマークリスト（作品をまたいでブックマークを順序つきで集める棚）のリスト本体の API。
 * 項目の操作・詳細は bookmarkListItems.ts。
 *
 * 認可は helpers/bookmarkListAccess.ts に集約する（**所有者のみ・admin も不可**）。
 * 共有の読み取りは第4段で足すので、今は他人のリストは読み書きとも 404。
 */
export function createBookmarkListsRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/bookmark-lists',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const scope = requireScope(req);
      // 自分の分と他人の共有分は互いに独立なので並列で引く（自分 → 他人の共有の順に返す）
      const [own, shared] = await Promise.all([
        db.bookmarkList.findMany({
          where: { userId },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          select: BOOKMARK_LIST_SELECT
        }),
        db.bookmarkList.findMany({
          where: { isShared: true, userId: { not: userId } },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: sharedBookmarkListSelect(scope)
        })
      ]);
      res.json([...own, ...shared].map((row) => toBookmarkListDto(row, userId)));
    })
  );

  router.post(
    '/bookmark-lists',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const meta = parseBookmarkListInput(
        createBookmarkListSchema,
        req.body,
        'ブックマークリストの入力値が不正です'
      );

      // 末尾に足す。0件なら 0 から始める
      const max = await db.bookmarkList.aggregate({ where: { userId }, _max: { sortOrder: true } });
      const created = await db.bookmarkList.create({
        data: { userId, ...meta, sortOrder: (max._max.sortOrder ?? -1) + 1 },
        select: BOOKMARK_LIST_SELECT
      });
      res.status(201).json(toBookmarkListDto(created, userId));
    })
  );

  /** `/order` は `/:id` より先に登録する（後から PUT /:id を足しても `:id==='order'` にならない） */
  router.put(
    '/bookmark-lists/order',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const { ids } = parseBookmarkListInput(
        reorderBookmarkListsSchema,
        req.body,
        '並び順の入力値が不正です'
      );

      // 他人の id が混ざるのは複数タブ・古い画面で普通に起きる。弾かず自分の分だけ反映する
      const own = await db.bookmarkList.findMany({
        where: { userId, id: { in: ids } },
        select: { id: true }
      });
      const mine = new Set(own.map((row) => row.id));

      await db.$transaction(
        ids
          .filter((id) => mine.has(id))
          .map((id, index) => db.bookmarkList.update({ where: { id }, data: { sortOrder: index } }))
      );
      res.json({ success: true });
    })
  );

  router.patch(
    '/bookmark-lists/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parseBookmarkListIdParam(req.params.id);
      await requireWritableBookmarkList(db, id, userId);
      const patch = parseBookmarkListInput(
        patchBookmarkListSchema,
        req.body,
        'ブックマークリストの入力値が不正です'
      );

      const updated = await db.bookmarkList.update({
        where: { id },
        data: patch,
        select: BOOKMARK_LIST_SELECT
      });
      res.json(toBookmarkListDto(updated, userId));
    })
  );

  router.delete(
    '/bookmark-lists/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parseBookmarkListIdParam(req.params.id);
      await requireWritableBookmarkList(db, id, userId);

      // 項目は onDelete: Cascade で道連れになる（ブックマーク本体は残る）
      await db.bookmarkList.delete({ where: { id } });
      res.json({ success: true });
    })
  );

  return router;
}

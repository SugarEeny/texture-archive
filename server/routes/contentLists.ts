import { Router, type Request } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { requireUserId, isAdminRequest } from '../helpers/requestUser';
import {
  ensureFavoritesList,
  requireWritableList,
  assertMutableMeta,
  parseListIdParam
} from '../helpers/contentListAccess';
import {
  LIST_INCLUDE,
  createListSchema,
  patchListSchema,
  bulkItemsSchema,
  parseListBody,
  toContentListDto,
  type ContentListItemDto
} from './contentListsDto';

/**
 * マイリスト（作品単位のお気に入り / ブックマーク）。
 *
 * お気に入りは独立テーブルではなく **systemKey='favorites' のリスト1件**として持つ。
 * 「この作品がどのリストに入っているか」という状態はどちらにせよ必要で、
 * お気に入りだけ別テーブルにするとカード描画のたびに2ソースを照合することになるため。
 *
 * 項目の追加・削除が POST トグルでなく PUT / DELETE なのは favorites.ts と同じ理由
 * （フロントが楽観更新でリトライ・連打・複数タブから叩くので、
 * 「現在値を読んで反転する」方式だと競合で状態が壊れる）。
 *
 * 認可は helpers/contentListAccess.ts に集約する。
 */

export function createContentListsRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/content-lists',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      await ensureFavoritesList(db, userId);

      // 自分のリスト・他人の共有リスト・自分のリストの項目は互いに独立なので並列で引く
      const [own, shared, items] = await Promise.all([
        db.contentList.findMany({
          where: { userId },
          // systemKey を nulls last で並べるとお気に入りが必ず先頭に来る
          orderBy: [{ systemKey: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
          include: LIST_INCLUDE
        }),
        db.contentList.findMany({
          where: { isShared: true, userId: { not: userId } },
          orderBy: { createdAt: 'asc' },
          include: LIST_INCLUDE
        }),
        // 他人の共有リストの項目は返さない。★とサブメニューのチェック判定に使うのは
        // 自分のリストだけで、共有リストの中身は /contents?list= で引くもの
        db.contentListItem.findMany({
          where: { list: { userId } },
          select: { listId: true, contentId: true, createdAt: true }
        })
      ]);

      res.json({
        lists: [...own, ...shared].map((row) => toContentListDto(row, userId)),
        items: items.map(
          (i): ContentListItemDto => ({
            listId: i.listId,
            contentId: i.contentId,
            addedAt: i.createdAt.toISOString()
          })
        )
      });
    })
  );

  router.post(
    '/content-lists',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const { name, icon } = parseListBody(createListSchema, req.body);

      const created = await db.contentList.create({
        // systemKey は null（通常リスト）。@@unique([userId, systemKey]) は
        // SQLite が NULL 同士を別物として扱うため何件でも作れる
        data: { userId, name, ...(icon ? { icon } : {}) },
        include: LIST_INCLUDE
      });
      res.status(201).json(toContentListDto(created, userId));
    })
  );

  router.patch(
    '/content-lists/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const listId = parseListIdParam(req.params.id);
      if (listId === null) throw new HttpError(400, 'list が不正です');
      const patch = parseListBody(patchListSchema, req.body);

      const list = await requireWritableList(db, listId, userId, isAdminRequest(req));
      // リネーム・アイコン・共有はメタ変更なのでお気に入りには許さない
      assertMutableMeta(list);

      const updated = await db.contentList.update({
        where: { id: listId },
        data: patch,
        include: LIST_INCLUDE
      });
      res.json(toContentListDto(updated, userId));
    })
  );

  router.delete(
    '/content-lists/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const listId = parseListIdParam(req.params.id);
      if (listId === null) throw new HttpError(400, 'list が不正です');

      const list = await requireWritableList(db, listId, userId, isAdminRequest(req));
      assertMutableMeta(list);

      // items は onDelete: Cascade で一緒に消える
      await db.contentList.delete({ where: { id: listId } });
      res.json({ success: true });
    })
  );

  /**
   * 項目を書き換える前の共通ガード。
   * メタ変更と違いお気に入りにも許すので assertMutableMeta は呼ばない（★トグルがこれを通る）。
   */
  async function requireItemWritableListId(req: Request): Promise<number> {
    const userId = requireUserId(req);
    const listId = parseListIdParam(req.params.id);
    if (listId === null) throw new HttpError(400, 'list が不正です');
    await requireWritableList(db, listId, userId, isAdminRequest(req));
    return listId;
  }

  /** 一括操作のレスポンス。フロントは itemCount だけ使う（項目は楽観更新済みのため） */
  async function itemCountResponse(listId: number) {
    return { itemCount: await db.contentListItem.count({ where: { listId } }) };
  }

  router.put(
    '/content-lists/:id/items/:contentId',
    asyncHandler(async (req, res) => {
      const contentId = parseListIdParam(req.params.contentId);
      if (contentId === null) throw new HttpError(400, 'contentId が不正です');

      // 認可と作品存在確認は互いに独立。★トグルの最ホットパスなので並列で引く
      // （論理削除済みの作品はリストに入れられない。既に入っている行は消さない）
      const [listId, aliveCount] = await Promise.all([
        requireItemWritableListId(req),
        db.content.count({ where: { id: contentId, deletedAt: null } })
      ]);
      if (aliveCount === 0) throw new HttpError(404, '作品が見つかりません');

      // 既に入っていれば createdAt を維持する（冪等）
      const item = await db.contentListItem.upsert({
        where: { listId_contentId: { listId, contentId } },
        create: { listId, contentId },
        update: {}
      });
      res.json({ listId, contentId, addedAt: item.createdAt.toISOString() });
    })
  );

  router.delete(
    '/content-lists/:id/items/:contentId',
    asyncHandler(async (req, res) => {
      const listId = await requireItemWritableListId(req);
      const contentId = parseListIdParam(req.params.contentId);
      if (contentId === null) throw new HttpError(400, 'contentId が不正です');

      // 入っていなくても解除は成功扱い（冪等）
      await db.contentListItem.deleteMany({ where: { listId, contentId } });
      res.json({ listId, contentId, removed: true });
    })
  );

  router.put(
    '/content-lists/:id/items',
    asyncHandler(async (req, res) => {
      const listId = await requireItemWritableListId(req);
      const { contentIds } = parseListBody(bulkItemsSchema, req.body);

      // 存在しない・論理削除済みの id は黙って捨てる（選択中に他タブで消された等）。
      // 既存項目の除外も必要: SQLite は createMany の skipDuplicates を
      // サポートしないため、重複を先に差し引いてから流し込む
      const [alive, already] = await Promise.all([
        db.content.findMany({
          where: { id: { in: contentIds }, deletedAt: null },
          select: { id: true }
        }),
        db.contentListItem.findMany({
          where: { listId, contentId: { in: contentIds } },
          select: { contentId: true }
        })
      ]);
      const existing = new Set(already.map((i) => i.contentId));
      const data = alive
        .filter((c) => !existing.has(c.id))
        .map((c) => ({ listId, contentId: c.id }));
      if (data.length > 0) await db.contentListItem.createMany({ data });

      res.json(await itemCountResponse(listId));
    })
  );

  router.delete(
    '/content-lists/:id/items',
    asyncHandler(async (req, res) => {
      const listId = await requireItemWritableListId(req);
      const { contentIds } = parseListBody(bulkItemsSchema, req.body);

      await db.contentListItem.deleteMany({ where: { listId, contentId: { in: contentIds } } });
      res.json(await itemCountResponse(listId));
    })
  );

  return router;
}

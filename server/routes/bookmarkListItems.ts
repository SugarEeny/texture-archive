import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { requireUserId, isAdminRequest } from '../helpers/requestUser';
import { requireScope } from '../middleware/accessScope';
import { loadBookmarkListDetail, ITEM_ORDER } from '../helpers/bookmarkList/detail';
import {
  parseBookmarkListIdParam,
  requireReadableBookmarkList,
  requireWritableBookmarkList
} from '../helpers/bookmarkListAccess';
import {
  MAX_BOOKMARK_LIST_ITEMS,
  addBookmarkListItemSchema,
  reorderBookmarkListItemsSchema,
  syncBookmarkListExcerptsSchema
} from '../helpers/bookmarkList/schema';
import { pickExcerptUpdates } from '../helpers/bookmarkList/excerptSync';
import { parseBookmarkListInput, toBookmarkListDto } from './bookmarkListsDto';

/**
 * ブックマークリストの項目の API（詳細・追加・解除・並べ替え・所属の逆引き）。
 *
 * 項目はブックマークを参照するだけで、位置も作品も写さない。作品はブックマーク経由でたどるので、
 * 重複整理の統合・実体の共有で contentId が付け替わっても追従する。
 * 項目の変化ではリスト本体の updatedAt を触らない（Playlist の項目操作と同じ）。
 */

function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';
}

export function createBookmarkListItemsRouter(db: PrismaClient) {
  const router = Router();

  /** 所属の逆引き。`/:id` より先に登録する（`memberships` を id として読ませない） */
  router.get(
    '/bookmark-lists/memberships/:bookmarkId',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const bookmarkId = parseBookmarkListIdParam(req.params.bookmarkId);
      const rows = await db.bookmarkListItem.findMany({
        where: { bookmarkId, list: { userId } },
        orderBy: { listId: 'asc' },
        select: { listId: true }
      });
      res.json({ listIds: rows.map((r) => r.listId) });
    })
  );

  /**
   * 小説の写し（抜粋・章名）の再計算結果を反映する。本文の解析はフロントでしかできないので、
   * 持ち主が小説を開いて解析が済んだ時に、自分のブックマーク分を送ってくる。
   * 他人のリスト・他人のブックマーク・別作品の id は黙って無視し、変わった行だけ書く。
   * `/:id` 系の PUT と衝突しない（`/bookmark-lists/:id` に PUT は無い）が、予約語として先に置く。
   */
  router.put(
    '/bookmark-lists/excerpts',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const { contentId, items: incoming } = parseBookmarkListInput(
        syncBookmarkListExcerptsSchema,
        req.body,
        '抜粋の入力値が不正です'
      );
      if (incoming.length === 0) {
        res.json({ updated: 0 });
        return;
      }

      const rows = await db.bookmarkListItem.findMany({
        where: {
          bookmarkId: { in: incoming.map((i) => i.bookmarkId) },
          list: { userId },
          bookmark: { userId, contentId }
        },
        select: { listId: true, bookmarkId: true, excerpt: true, chapterTitle: true }
      });
      const updates = pickExcerptUpdates(rows, incoming);
      if (updates.length > 0) {
        await db.$transaction(
          updates.map((u) =>
            db.bookmarkListItem.update({
              where: { listId_bookmarkId: { listId: u.listId, bookmarkId: u.bookmarkId } },
              data: { excerpt: u.excerpt, chapterTitle: u.chapterTitle }
            })
          )
        );
      }
      res.json({ updated: updates.length });
    })
  );

  /**
   * 詳細。**items（並び）・contents（作品）・files（曲）を分けて返す**。
   * 作品は contentId で重複排除して 1 回だけ載せ、閲覧者の権限で解決する（withMaturity）。
   * 見えない作品の項目も行は残し、unavailable で理由を返す。
   */
  router.get(
    '/bookmark-lists/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const scope = requireScope(req);
      const id = parseBookmarkListIdParam(req.params.id);
      const list = await requireReadableBookmarkList(db, id, userId);

      const isOwner = list.userId === userId;
      const detail = await loadBookmarkListDetail(
        db,
        id,
        userId,
        scope,
        isAdminRequest(req),
        isOwner
      );
      const dto = toBookmarkListDto(list, userId);
      // 持ち主以外の件数は見えない項目を落とした後の数（一覧の sharedBookmarkListSelect と同じ数になる）
      const itemCount = isOwner ? dto.itemCount : detail.items.length;
      res.json({ ...dto, itemCount, ...detail });
    })
  );

  /** 末尾へ追加。既に入っていれば何もしない（冪等） */
  router.put(
    '/bookmark-lists/:id/items/:bookmarkId',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parseBookmarkListIdParam(req.params.id);
      const bookmarkId = parseBookmarkListIdParam(req.params.bookmarkId);
      await requireWritableBookmarkList(db, id, userId);
      const meta = parseBookmarkListInput(
        addBookmarkListItemSchema,
        req.body ?? {},
        'ブックマークリストの項目が不正です'
      );

      // 入れられるのはリスト所有者本人のブックマークだけ（他人のは存在も伏せて 404）
      const bookmark = await db.contentBookmark.findFirst({
        where: { id: bookmarkId, userId },
        select: { id: true }
      });
      if (!bookmark) throw new HttpError(404, 'ブックマークが見つかりません');

      const [existing, count, max] = await Promise.all([
        db.bookmarkListItem.findUnique({
          where: { listId_bookmarkId: { listId: id, bookmarkId } },
          select: { listId: true }
        }),
        db.bookmarkListItem.count({ where: { listId: id } }),
        db.bookmarkListItem.aggregate({ where: { listId: id }, _max: { position: true } })
      ]);

      if (!existing) {
        if (count >= MAX_BOOKMARK_LIST_ITEMS) {
          throw new HttpError(
            400,
            `1 つのリストに入れられるのは ${MAX_BOOKMARK_LIST_ITEMS} 件までです`,
            { code: 'bookmark_list_full' }
          );
        }
        try {
          await db.bookmarkListItem.create({
            data: {
              listId: id,
              bookmarkId,
              position: (max._max.position ?? -1) + 1,
              excerpt: meta.excerpt ?? null,
              chapterTitle: meta.chapterTitle ?? null
            }
          });
        } catch (e) {
          // 同時に同じブックマークが入った場合は冪等扱い
          if (!isUniqueViolation(e)) throw e;
        }
      }

      res.json({ itemCount: await db.bookmarkListItem.count({ where: { listId: id } }) });
    })
  );

  /**
   * 並べ替え。`/items/:bookmarkId`（PUT）と衝突しないよう、パスは `/items/reorder` にしない。
   * bookmarkIds の順に並べ、リストに無い id は無視し、含まれない項目は元の順のまま後ろへ回す。
   */
  router.put(
    '/bookmark-lists/:id/reorder',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parseBookmarkListIdParam(req.params.id);
      await requireWritableBookmarkList(db, id, userId);
      const { bookmarkIds } = parseBookmarkListInput(
        reorderBookmarkListItemsSchema,
        req.body,
        '並び順の入力値が不正です'
      );

      const current = await db.bookmarkListItem.findMany({
        where: { listId: id },
        orderBy: ITEM_ORDER,
        select: { bookmarkId: true, position: true }
      });
      const inList = new Set(current.map((r) => r.bookmarkId));
      const head = [...new Set(bookmarkIds)].filter((b) => inList.has(b));
      const placed = new Set(head);
      const ordered = [...head, ...current.map((r) => r.bookmarkId).filter((b) => !placed.has(b))];

      const positionOf = new Map(current.map((r) => [r.bookmarkId, r.position]));
      await db.$transaction(
        ordered
          .map((bookmarkId, position) => ({ bookmarkId, position }))
          .filter((o) => positionOf.get(o.bookmarkId) !== o.position)
          .map((o) =>
            db.bookmarkListItem.update({
              where: { listId_bookmarkId: { listId: id, bookmarkId: o.bookmarkId } },
              data: { position: o.position }
            })
          )
      );

      res.json({ success: true });
    })
  );

  /** 外す。入っていなくても成功（冪等）。position の穴は詰めない */
  router.delete(
    '/bookmark-lists/:id/items/:bookmarkId',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parseBookmarkListIdParam(req.params.id);
      const bookmarkId = parseBookmarkListIdParam(req.params.bookmarkId);
      await requireWritableBookmarkList(db, id, userId);

      await db.bookmarkListItem.deleteMany({ where: { listId: id, bookmarkId } });
      res.json({ itemCount: await db.bookmarkListItem.count({ where: { listId: id } }) });
    })
  );

  return router;
}

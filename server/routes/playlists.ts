import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { requireUserId } from '../helpers/requestUser';
import {
  PLAYLIST_SELECT,
  parsePlaylistIdParam,
  requireReadablePlaylist,
  requireWritablePlaylist
} from '../helpers/playlistAccess';
import { contentListInclude } from '../helpers/contentIncludes';
import { withMaturity } from '../helpers/contentScope';
import { canSeeAdultTags } from '../helpers/tagScope';
import { requireScope } from '../middleware/accessScope';
import { isAdminRequest } from '../helpers/requestUser';
import { formatContentItem } from '../helpers/contentMapper';
import {
  createPlaylistSchema,
  patchPlaylistSchema,
  reorderPlaylistsSchema,
  playlistItemsSchema,
  reorderPlaylistItemsSchema,
  parsePlaylistInput,
  toPlaylistDto,
  toPlaylistItemDto,
  dedupePlaylistItems
} from './playlistsDto';

/**
 * ユーザーが作るプレイリスト（= 保存された再生キュー）。
 *
 * 一覧は「自分の全件 + 他人の共有全件」で、項目（items）本体は載せない（件数だけ）。
 * 中身は GET /playlists/:id で1件ずつ取る。
 *
 * 認可は helpers/playlistAccess.ts に集約する（**編集は所有者のみ・admin も不可**）。
 * ContentList の favorites / Dashboard の既定盤にあたる「システム項目の自動生成」は
 * プレイリストには無いので、一覧の取得は全クエリを並列にできる（ensure の直列部分が無い）。
 */
export function createPlaylistsRouter(db: PrismaClient) {
  const router = Router();

  const ORDER_BY = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }];

  router.get(
    '/playlists',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);

      // 自分の分と他人の共有分は互いに独立なので並列で引く
      const [own, shared] = await Promise.all([
        db.playlist.findMany({ where: { userId }, orderBy: ORDER_BY, select: PLAYLIST_SELECT }),
        db.playlist.findMany({
          where: { isShared: true, userId: { not: userId } },
          orderBy: ORDER_BY,
          select: PLAYLIST_SELECT
        })
      ]);

      res.json([...own, ...shared].map((row) => toPlaylistDto(row, userId)));
    })
  );

  router.post(
    '/playlists',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const meta = parsePlaylistInput(
        createPlaylistSchema,
        req.body,
        'プレイリストの入力値が不正です'
      );

      // 末尾に足す。0件なら 0 から始める（dashboards の POST と同型）
      const max = await db.playlist.aggregate({ where: { userId }, _max: { sortOrder: true } });
      const created = await db.playlist.create({
        data: { userId, ...meta, sortOrder: (max._max.sortOrder ?? -1) + 1 },
        select: PLAYLIST_SELECT
      });

      res.status(201).json(toPlaylistDto(created, userId));
    })
  );

  /**
   * `/playlists/order` は `/playlists/:id` より**先に**登録する。
   * 現状 `:id` 側に PUT は無いので実害は出ないが、後から PUT /:id を足した瞬間に
   * `:id === 'order'` として解釈され並べ替えが壊れる（dashboards が踏んだのと同じ罠）。
   */
  router.put(
    '/playlists/order',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const { ids } = parsePlaylistInput(
        reorderPlaylistsSchema,
        req.body,
        '並び順の入力値が不正です'
      );

      // 他人の ID が混ざるのは複数タブ・古い画面からの送信で普通に起きる。
      // 全体を 403 で失敗させず、自分の分だけ反映して受け流す
      const own = await db.playlist.findMany({
        where: { userId, id: { in: ids } },
        select: { id: true }
      });
      const mine = new Set(own.map((row) => row.id));

      // 並び替えは互いに独立な UPDATE なので並列で流す
      await Promise.all(
        ids
          .filter((id) => mine.has(id))
          .map((id, index) => db.playlist.update({ where: { id }, data: { sortOrder: index } }))
      );

      res.json({ success: true });
    })
  );

  router.patch(
    '/playlists/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parsePlaylistIdParam(req.params.id);
      await requireWritablePlaylist(db, id, userId);
      const patch = parsePlaylistInput(
        patchPlaylistSchema,
        req.body,
        'プレイリストの入力値が不正です'
      );

      const updated = await db.playlist.update({
        where: { id },
        data: patch,
        select: PLAYLIST_SELECT
      });
      res.json(toPlaylistDto(updated, userId));
    })
  );

  /**
   * 詳細。**items（並び）と contents（作品情報）を分けて返す**。
   *
   * 同じアルバムの30トラックが入っていると作品は1件なのに DTO が30回繰り返されるので、
   * 作品側は contentId で重複排除して1回だけ載せ、クライアントが Map を組んで突き合わせる。
   *
   * 作品情報は**閲覧者の権限で解決する**（所有者の権限で代理実行しない）。共有プレイリスト
   * 経由でレーティング制限が漏れる経路を原理的に作らないため、withMaturity を必ず掛ける。
   * 論理削除済みの作品も同じ理由でここで落とす（項目の行自体は残す＝復元したら戻る）。
   */
  router.get(
    '/playlists/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parsePlaylistIdParam(req.params.id);
      const playlist = await requireReadablePlaylist(db, id, userId);

      const items = await db.playlistItem.findMany({
        where: { playlistId: id },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        select: { id: true, contentId: true, fileIndex: true, fileName: true, position: true }
      });

      const contentIds = [...new Set(items.map((i) => i.contentId))];
      const rows = contentIds.length
        ? await db.content.findMany({
            where: withMaturity({ id: { in: contentIds }, deletedAt: null }, requireScope(req)),
            include: contentListInclude(userId, requireScope(req))
          })
        : [];

      res.json({
        ...toPlaylistDto(playlist, userId),
        items: items.map(toPlaylistItemDto),
        contents: rows.map((row) =>
          formatContentItem(row, isAdminRequest(req), canSeeAdultTags(requireScope(req)))
        )
      });
    })
  );

  /**
   * キューのスナップショット保存（全置換）。
   *
   * 消してから書く順序にするのは @@unique([playlistId, contentId, fileIndex]) と衝突しないため。
   * 入力自体に重複があると createMany が P2002 で 500 になるので、先頭優先で先に畳む
   * （SQLite の createMany に skipDuplicates は無い）。
   * 存在しない・論理削除済みの作品 id は黙って捨てる（選択中に他タブで消された等）。
   */
  router.put(
    '/playlists/:id/items',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parsePlaylistIdParam(req.params.id);
      await requireWritablePlaylist(db, id, userId);
      const { items } = parsePlaylistInput(
        playlistItemsSchema,
        req.body,
        'プレイリストの項目が不正です'
      );

      const deduped = dedupePlaylistItems(items);
      const alive = deduped.length
        ? await db.content.findMany({
            where: { id: { in: [...new Set(deduped.map((i) => i.contentId))] }, deletedAt: null },
            select: { id: true }
          })
        : [];
      const aliveIds = new Set(alive.map((c) => c.id));

      const data = deduped
        .filter((i) => aliveIds.has(i.contentId))
        .map((i, position) => ({ playlistId: id, ...i, position }));

      // 消してから書く（逆順だと unique 制約に自分自身がぶつかる）
      await db.$transaction([
        db.playlistItem.deleteMany({ where: { playlistId: id } }),
        ...(data.length ? [db.playlistItem.createMany({ data })] : [])
      ]);

      res.json({ itemCount: data.length });
    })
  );

  /**
   * 項目の並べ替え。ids は **PlaylistItem.id**（作品 id ではない）。
   * `/items/reorder` は `/items/:itemId` より先に登録する（前者は PUT・後者は DELETE なので
   * 現状は衝突しないが、後から PUT /items/:itemId を足すと :itemId==='reorder' になる）。
   */
  router.put(
    '/playlists/:id/items/reorder',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parsePlaylistIdParam(req.params.id);
      await requireWritablePlaylist(db, id, userId);
      const { ids } = parsePlaylistInput(
        reorderPlaylistItemsSchema,
        req.body,
        '並び順の入力値が不正です'
      );

      // 他のプレイリストの項目 id が混ざるのは複数タブ・古い画面からの送信で普通に起きる。
      // 全体を失敗させず、このプレイリストの分だけ 0 から詰めて反映する（/playlists/order と同方針）
      const own = await db.playlistItem.findMany({
        where: { playlistId: id, id: { in: ids } },
        select: { id: true }
      });
      const mine = new Set(own.map((row) => row.id));

      await db.$transaction(
        ids
          .filter((itemId) => mine.has(itemId))
          .map((itemId, position) =>
            db.playlistItem.update({ where: { id: itemId }, data: { position } })
          )
      );

      res.json({ success: true });
    })
  );

  /**
   * 末尾へ追加。既に入っている (contentId, fileIndex) は黙って飛ばす（冪等）。
   * position は既存の最大値の次から連番で振る。
   */
  router.post(
    '/playlists/:id/items',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parsePlaylistIdParam(req.params.id);
      await requireWritablePlaylist(db, id, userId);
      const { items } = parsePlaylistInput(
        playlistItemsSchema,
        req.body,
        'プレイリストの項目が不正です'
      );

      const deduped = dedupePlaylistItems(items);
      const contentIds = [...new Set(deduped.map((i) => i.contentId))];

      // 作品の生存確認・既存項目・採番の起点は互いに独立なので並列で引く
      const [alive, already, max] = await Promise.all([
        contentIds.length
          ? db.content.findMany({
              where: { id: { in: contentIds }, deletedAt: null },
              select: { id: true }
            })
          : Promise.resolve([]),
        db.playlistItem.findMany({
          where: { playlistId: id, contentId: { in: contentIds } },
          select: { contentId: true, fileIndex: true }
        }),
        db.playlistItem.aggregate({ where: { playlistId: id }, _max: { position: true } })
      ]);

      const aliveIds = new Set(alive.map((c) => c.id));
      const existing = new Set(already.map((i) => `${i.contentId}:${i.fileIndex}`));
      const start = (max._max.position ?? -1) + 1;

      const data = deduped
        .filter((i) => aliveIds.has(i.contentId) && !existing.has(`${i.contentId}:${i.fileIndex}`))
        .map((i, offset) => ({ playlistId: id, ...i, position: start + offset }));

      if (data.length > 0) await db.playlistItem.createMany({ data });

      res.json({ itemCount: await db.playlistItem.count({ where: { playlistId: id } }) });
    })
  );

  router.delete(
    '/playlists/:id/items/:itemId',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parsePlaylistIdParam(req.params.id);
      await requireWritablePlaylist(db, id, userId);
      const itemId = parsePlaylistIdParam(req.params.itemId);

      // playlistId も条件に入れることで、他のプレイリストの項目 id を渡されても消せない。
      // 入っていなくても成功扱い（冪等）。position の穴は詰めない（orderBy のタイブレークで吸収）
      await db.playlistItem.deleteMany({ where: { id: itemId, playlistId: id } });
      res.json({ itemCount: await db.playlistItem.count({ where: { playlistId: id } }) });
    })
  );

  router.delete(
    '/playlists/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parsePlaylistIdParam(req.params.id);
      await requireWritablePlaylist(db, id, userId);

      // 項目は onDelete: Cascade で道連れになる
      await db.playlist.delete({ where: { id } });
      res.json({ success: true });
    })
  );

  return router;
}

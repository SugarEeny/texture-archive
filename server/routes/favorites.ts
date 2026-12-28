import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { requireUserId } from '../helpers/requestUser';

/**
 * クリエイター / パブリッシャー / シリーズのお気に入り。**行の存在＝お気に入り**で、
 * 中間テーブル（user_favorite_*）はユーザーごとに独立する。
 *
 * トグル用の POST ではなく PUT / DELETE にしてあるのは冪等にするため。
 * フロントは楽観更新でリトライ・連打・複数タブから叩くので、
 * 「現在値を読んで反転する」方式だと競合で状態が壊れる。
 *
 * パスを /favorites/<kind>/:id に寄せているのは writeGuard のアローリスト
 * （server/helpers/writeGuard.ts）を1プレフィックス2行で書けるようにするため。
 */

interface FavoriteRow {
  id: number;
  favoritedAt: string;
}

/**
 * kind ごとの差分。Prisma の3デリゲートは型が別なのでジェネリクスにせず、
 * kind 単位の具体クロージャで畳む。
 */
interface KindOps {
  /** URL セグメント（/favorites/<segment>/:id） */
  segment: string;
  /** GET のレスポンスキー */
  key: 'creator' | 'publisher' | 'series';
  exists: (id: number) => Promise<boolean>;
  list: (userId: string) => Promise<FavoriteRow[]>;
  /** 既に登録済みなら createdAt を維持して既存行を返す */
  add: (userId: string, id: number) => Promise<Date>;
  remove: (userId: string, id: number) => Promise<void>;
  notFoundMessage: string;
}

function buildKinds(db: PrismaClient): KindOps[] {
  return [
    {
      segment: 'creators',
      key: 'creator',
      exists: async (id) => (await db.creator.count({ where: { id } })) > 0,
      list: async (userId) =>
        (
          await db.userFavoriteCreator.findMany({
            where: { userId },
            select: { creatorId: true, createdAt: true },
            orderBy: { createdAt: 'desc' }
          })
        ).map((f) => ({ id: f.creatorId, favoritedAt: f.createdAt.toISOString() })),
      add: async (userId, creatorId) =>
        (
          await db.userFavoriteCreator.upsert({
            where: { userId_creatorId: { userId, creatorId } },
            create: { userId, creatorId },
            update: {}
          })
        ).createdAt,
      remove: async (userId, creatorId) => {
        await db.userFavoriteCreator.deleteMany({ where: { userId, creatorId } });
      },
      notFoundMessage: 'クリエイターが見つかりません'
    },
    {
      segment: 'publishers',
      key: 'publisher',
      exists: async (id) => (await db.publisher.count({ where: { id } })) > 0,
      list: async (userId) =>
        (
          await db.userFavoritePublisher.findMany({
            where: { userId },
            select: { publisherId: true, createdAt: true },
            orderBy: { createdAt: 'desc' }
          })
        ).map((f) => ({ id: f.publisherId, favoritedAt: f.createdAt.toISOString() })),
      add: async (userId, publisherId) =>
        (
          await db.userFavoritePublisher.upsert({
            where: { userId_publisherId: { userId, publisherId } },
            create: { userId, publisherId },
            update: {}
          })
        ).createdAt,
      remove: async (userId, publisherId) => {
        await db.userFavoritePublisher.deleteMany({ where: { userId, publisherId } });
      },
      notFoundMessage: 'パブリッシャーが見つかりません'
    },
    {
      segment: 'series',
      key: 'series',
      exists: async (id) => (await db.series.count({ where: { id } })) > 0,
      list: async (userId) =>
        (
          await db.userFavoriteSeries.findMany({
            where: { userId },
            select: { seriesId: true, createdAt: true },
            orderBy: { createdAt: 'desc' }
          })
        ).map((f) => ({ id: f.seriesId, favoritedAt: f.createdAt.toISOString() })),
      add: async (userId, seriesId) =>
        (
          await db.userFavoriteSeries.upsert({
            where: { userId_seriesId: { userId, seriesId } },
            create: { userId, seriesId },
            update: {}
          })
        ).createdAt,
      remove: async (userId, seriesId) => {
        await db.userFavoriteSeries.deleteMany({ where: { userId, seriesId } });
      },
      notFoundMessage: 'シリーズが見つかりません'
    }
  ];
}

// パスをテンプレート文字列で組み立てているため Express の型は string[] の可能性を含む。
// 配列は不正入力として弾く
function parseTargetId(raw: string | string[]): number {
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'id が不正です');
  }
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'id が不正です');
  }
  return id;
}

export function createFavoritesRouter(db: PrismaClient) {
  const router = Router();
  const kinds = buildKinds(db);

  router.get(
    '/favorites',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const lists = await Promise.all(kinds.map((k) => k.list(userId)));
      res.json(Object.fromEntries(kinds.map((k, i) => [k.key, lists[i]])));
    })
  );

  for (const kind of kinds) {
    router.put(
      `/favorites/${kind.segment}/:id`,
      asyncHandler(async (req, res) => {
        const userId = requireUserId(req);
        const id = parseTargetId(req.params.id);
        if (!(await kind.exists(id))) {
          throw new HttpError(404, kind.notFoundMessage);
        }
        const favoritedAt = await kind.add(userId, id);
        res.json({ isFavorite: true, favoritedAt: favoritedAt.toISOString() });
      })
    );

    router.delete(
      `/favorites/${kind.segment}/:id`,
      asyncHandler(async (req, res) => {
        const userId = requireUserId(req);
        const id = parseTargetId(req.params.id);
        // 対象が既に消えていても解除は成功扱い（冪等）
        await kind.remove(userId, id);
        res.json({ isFavorite: false });
      })
    );
  }

  return router;
}

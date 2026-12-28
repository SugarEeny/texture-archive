import type { RequestHandler, Request } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { HttpError } from '../helpers/HttpError';
import { isContentVisible, isUnrestricted, type AccessScope } from '../helpers/contentScope';

/**
 * 視聴制限のスコープ構築と単品ガード。
 *
 * 制限判定に必要なのは「許可レーティング集合」と「未設定作品を見せるか」の2つだけで、
 * どちらもリクエストごとに変わらない。毎回 DB を引くとページ画像や動画セグメントの
 * ホットパスでクエリが増えるため、モジュールレベルにキャッシュを持つ。
 *
 * キャッシュは server-performance 規約の3点セット:
 *   ① 無効化（ユーザー更新時 invalidateUserScope / 作品更新時 invalidateContentRating）
 *   ② 上限（LRU）
 *   ③ テスト専用 resetAccessScopeCacheForTest()
 */

const USER_CACHE_LIMIT = 200;
const CONTENT_CACHE_LIMIT = 2000;

const userScopeCache = new Map<
  string,
  { allowedMaturityIds: string[] | null; allowUnrated: boolean }
>();
const contentRatingCache = new Map<number, string | null>();

function lruGet<K, V>(cache: Map<K, V>, key: K): V | undefined {
  if (!cache.has(key)) return undefined;
  const v = cache.get(key) as V;
  // get のたびに再挿入して最近使ったものを末尾へ寄せる
  cache.delete(key);
  cache.set(key, v);
  return v;
}

function lruSet<K, V>(cache: Map<K, V>, key: K, value: V, limit: number): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > limit) {
    const oldest = cache.keys().next().value as K | undefined;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

/** ユーザーの許可レーティングを更新したら呼ぶ */
export function invalidateUserScope(userId: string): void {
  userScopeCache.delete(userId);
}

/** 作品のレーティングを変更・削除したら呼ぶ */
export function invalidateContentRating(contentId: number): void {
  contentRatingCache.delete(contentId);
}

/** DB を丸ごと差し替えた後に呼ぶ（復元）。誰の許可も作品のレーティングも信用できなくなる */
export function clearAccessScopeCache(): void {
  userScopeCache.clear();
  contentRatingCache.clear();
}

export function resetAccessScopeCacheForTest(): void {
  clearAccessScopeCache();
}

async function loadUserScope(
  db: PrismaClient,
  userId: string
): Promise<{ allowedMaturityIds: string[] | null; allowUnrated: boolean }> {
  const cached = lruGet(userScopeCache, userId);
  if (cached) return cached;

  const [allows, user] = await Promise.all([
    db.userMaturityAllow.findMany({ where: { userId }, select: { maturityRatingId: true } }),
    db.user.findUnique({ where: { id: userId }, select: { allowUnratedContent: true } })
  ]);

  const value = {
    // 行が0件 = 制限なし
    allowedMaturityIds: allows.length ? allows.map((a) => a.maturityRatingId) : null,
    allowUnrated: user?.allowUnratedContent ?? true
  };
  lruSet(userScopeCache, userId, value, USER_CACHE_LIMIT);
  return value;
}

/** requireAuth の後に置く。req.scope を組み立てる */
export function createAccessScope(db: PrismaClient): RequestHandler {
  return (req, res, next) => {
    const user = req.user;
    if (!user) {
      next();
      return;
    }
    if (user.role === 'admin') {
      // admin は常に無制限。DB を引かない
      req.scope = {
        userId: user.id,
        isAdmin: true,
        allowedMaturityIds: null,
        allowUnrated: true
      };
      next();
      return;
    }
    loadUserScope(db, user.id)
      .then((s) => {
        req.scope = { userId: user.id, isAdmin: false, ...s };
        next();
      })
      .catch(next);
  };
}

/** req.scope を取り出す。createAccessScope より前で呼ぶとここで落ちる */
export function requireScope(req: Request): AccessScope {
  if (!req.scope) throw new HttpError(401, '認証が必要です');
  return req.scope;
}

async function ratingOf(db: PrismaClient, contentId: number): Promise<string | null | undefined> {
  const cached = lruGet(contentRatingCache, contentId);
  if (cached !== undefined) return cached;

  const row = await db.content.findUnique({
    where: { id: contentId },
    select: { maturityRatingId: true }
  });
  if (!row) return undefined;
  lruSet(contentRatingCache, contentId, row.maturityRatingId, CONTENT_CACHE_LIMIT);
  return row.maturityRatingId;
}

/**
 * 単品ガード。`/api/contents/:id` と `/api/media/:id/thumbnail` に噛ませる。
 *
 * - id が数値でないパス（/contents/count, /contents/batch-delete 等）は素通し。
 *   これらは集合系なので where フラグメント側で塞ぐ
 * - 制限に掛かる作品は **404**（403 だと存在が漏れる）
 */
export function createContentAccessGuard(db: PrismaClient): RequestHandler {
  return (req, res, next) => {
    const scope = req.scope;
    // admin / 無制限ユーザーは判定自体を省く（ホットパスのクエリを増やさない）
    if (!scope || isUnrestricted(scope)) {
      next();
      return;
    }
    const raw = req.params.id;
    const id = Number(raw);
    if (!raw || !Number.isInteger(id)) {
      next();
      return;
    }
    ratingOf(db, id)
      .then((rating) => {
        // 作品が存在しない場合は各ルートの 404 処理に委ねる
        if (rating === undefined) {
          next();
          return;
        }
        if (!isContentVisible(scope, rating)) {
          next(new HttpError(404, 'Content not found'));
          return;
        }
        next();
      })
      .catch(next);
  };
}

import type { RequestHandler } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { hashApiKeyToken, looksLikeApiKeyToken } from '../helpers/apiKeyToken';
import { parseScopes, type ApiScope } from '../helpers/apiScopes';
import { requiredScopeFor } from '../helpers/apiScopeRules';

/**
 * API キー認証。**`requireAuth` の前**に置き、Bearer / クエリキーを先に解決する。
 *
 * - 資格情報が無ければ素通し（`next()`）— 後段の Cookie 認証に委ねる。ここで 401 に
 *   すると既存 UI が一切通らなくなる
 * - 提示されたのに無効なら**その場で 401**。黙って Cookie へフォールバックすると
 *   「キーが違う」のか「Cookie が無い」のか切り分けられない
 *
 * 検証結果はモジュールレベルの LRU にキャッシュする（server-performance 規約の3点セット）。
 * ページ画像を秒間数枚引く用途で毎回 DB を引かないため。
 *   ① 無効化 — 失効時 `invalidateApiKey` / ユーザー無効化時 `invalidateApiKeysForUser`、
 *      加えて取りこぼし用の短い TTL
 *   ② 上限 — LRU
 *   ③ テスト専用 `resetApiKeyCacheForTest()`
 */

const CACHE_LIMIT = 200;

/**
 * キャッシュの生存時間。失効・無効化は明示的な invalidate で即時反映されるが、
 * それを呼び忘れた経路（DB を直接触る等）でも最大この時間で追いつくための保険。
 * 短くすると DB 負荷が上がるだけなので、安全側に倒しつつ実用的な値にしている。
 */
const CACHE_TTL_MS = 30_000;

/** `lastUsedAt` の更新間隔。毎リクエスト書くとページ画像1枚ごとに書き込みが走る */
const LAST_USED_WRITE_INTERVAL_MS = 5 * 60_000;

/**
 * クエリ経由のキーを許すスコープ。
 *
 * `<img src>` / `<video src>` に直接書ける必要があるのは配信系だけ。クエリは
 * ブラウザ履歴・共有リンク・ブックマークに残るため、露出させる面をここに限る
 * （書き込みや一覧・統計まで開けると、URL を1つ共有しただけで権限が丸ごと渡る）。
 */
const QUERY_ALLOWED_SCOPES: ReadonlySet<ApiScope> = new Set(['files:read', 'media:read']);

interface CachedKey {
  keyId: string;
  userId: string;
  username: string;
  role: string;
  scopes: ApiScope[];
  /** キャッシュに載せた時刻。TTL 判定に使う */
  cachedAtMs: number;
  /** 最後に lastUsedAt を DB へ書いた時刻 */
  lastUsedWrittenMs: number;
}

const cache = new Map<string, CachedKey>();

function lruGet(key: string): CachedKey | undefined {
  const v = cache.get(key);
  if (!v) return undefined;
  // get のたびに再挿入して最近使ったものを末尾へ寄せる
  cache.delete(key);
  cache.set(key, v);
  return v;
}

function lruSet(key: string, value: CachedKey): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

/** キーを失効・更新したら呼ぶ */
export function invalidateApiKey(tokenHash: string): void {
  cache.delete(tokenHash);
}

/** ユーザーを無効化・削除・降格したら呼ぶ（そのユーザーの全キーを捨てる） */
export function invalidateApiKeysForUser(userId: string): void {
  for (const [hash, v] of cache) {
    if (v.userId === userId) cache.delete(hash);
  }
}

/** DB を丸ごと差し替えた後に呼ぶ（復元）。消えたはずのキーが TTL のあいだ通り続けるのを防ぐ */
export function clearApiKeyCache(): void {
  cache.clear();
}

export function resetApiKeyCacheForTest(): void {
  clearApiKeyCache();
}

/**
 * リクエストからトークンを取り出す。
 *
 * クエリ経路を GET/HEAD に限るのは、`<img src>` / `<video src>` に直接書ける
 * 必要があるのが配信系だけで、書き込みにクエリ経路を作ると URL 履歴や
 * 共有リンク経由で破壊的操作を誘発しやすくなるため。
 */
function extractToken(req: {
  method: string;
  headers: Record<string, unknown>;
  query: Record<string, unknown>;
}): { token: string; via: 'header' | 'query' } | null {
  const auth = req.headers['authorization'];
  if (typeof auth === 'string') {
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    // Bearer 以外のスキーム（Basic 等）は自前の資格情報ではないので判断を後段へ渡す
    if (m) return { token: m[1] as string, via: 'header' };
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    const q = req.query['api_key'];
    if (typeof q === 'string' && q) return { token: q, via: 'query' };
  }
  return null;
}

async function loadKey(db: PrismaClient, tokenHash: string): Promise<CachedKey | null> {
  const row = await db.apiKey.findUnique({
    where: { tokenHash },
    include: { user: true }
  });
  if (!row) return null;
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;
  // 無効化されたユーザーのキーは死ぬ。ここが漏れるとユーザー無効化が骨抜きになる
  if (row.user.disabledAt) return null;

  const now = Date.now();
  return {
    keyId: row.id,
    userId: row.userId,
    username: row.user.username,
    role: row.user.role,
    scopes: parseScopes(row.scopes),
    cachedAtMs: now,
    lastUsedWrittenMs: row.lastUsedAt?.getTime() ?? 0
  };
}

export function createApiKeyAuth(db: PrismaClient): RequestHandler {
  return (req, res, next) => {
    const found = extractToken(req);
    if (!found) {
      next();
      return;
    }
    // 形式が違うものは DB を引かずに弾く
    if (!looksLikeApiKeyToken(found.token)) {
      res.status(401).json({ error: 'API キーが不正です' });
      return;
    }
    // クエリ経由は配信系の面だけに限る。スコープの有無ではなく**パスが要求する
    // スコープ**で判定するので、キーが広い権限を持っていても露出面は広がらない
    if (found.via === 'query') {
      const required = requiredScopeFor(req.method, req.path);
      if (!required || !QUERY_ALLOWED_SCOPES.has(required)) {
        res.status(401).json({ error: 'この API はクエリパラメータのキーでは利用できません' });
        return;
      }
    }

    const tokenHash = hashApiKeyToken(found.token);
    const cached = lruGet(tokenHash);
    const fresh = cached && Date.now() - cached.cachedAtMs < CACHE_TTL_MS ? cached : undefined;

    const resolve = fresh ? Promise.resolve(fresh) : loadKey(db, tokenHash);
    resolve
      .then((entry) => {
        if (!entry) {
          cache.delete(tokenHash);
          res.status(401).json({ error: 'API キーが不正です' });
          return;
        }
        if (entry !== fresh) lruSet(tokenHash, entry);

        req.user = { id: entry.userId, username: entry.username, role: entry.role };
        req.apiKey = { id: entry.keyId, scopes: entry.scopes, via: found.via };

        touchLastUsed(db, tokenHash, entry);
        next();
      })
      .catch(next);
  };
}

/**
 * 最終利用日時の更新。一定間隔より古いときだけ書く（fire-and-forget）。
 * 表示用の情報なので、書き込みに失敗してもリクエスト本体は止めない。
 */
function touchLastUsed(db: PrismaClient, tokenHash: string, entry: CachedKey): void {
  const now = Date.now();
  if (now - entry.lastUsedWrittenMs < LAST_USED_WRITE_INTERVAL_MS) return;
  entry.lastUsedWrittenMs = now;
  void db.apiKey
    .update({ where: { tokenHash }, data: { lastUsedAt: new Date(now) } })
    .catch(() => undefined);
}

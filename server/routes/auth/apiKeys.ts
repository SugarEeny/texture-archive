import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { requireUserId } from '../../helpers/requestUser';
import { generateApiKeyToken } from '../../helpers/apiKeyToken';
import {
  grantableScopesFor,
  isApiScope,
  parseScopes,
  serializeScopes
} from '../../helpers/apiScopes';
import { invalidateApiKey } from '../../middleware/apiKeyAuth';
import { createRequireAuth } from '../../helpers/auth';

/**
 * API キーの発行・一覧・失効。
 *
 * **`/api/auth` 配下にマウントする**（sessions.ts と同じ構造）。あちらは
 * `server/index.ts` L116 で `createApiKeyAuth` より前に登録されるため、
 * このルータへのリクエストは API キー認証層に到達しない。結果として
 * 「API キーで API キーを発行する / パスワードを変える」経路が**構造的に**
 * 存在しなくなる（ルール表への書き忘れに依存しない安全性）。
 */

const MAX_NAME_LENGTH = 60;
const MAX_EXPIRES_DAYS = 3650;

/** レスポンスに載せてよいフィールド。tokenHash を絶対に含めない */
const KEY_SELECT = {
  id: true,
  name: true,
  prefix: true,
  scopes: true,
  expiresAt: true,
  lastUsedAt: true,
  createdAt: true
} as const;

type KeyRow = { scopes: string };
/** scopes はカンマ区切りで持っているので、API では配列に均す */
const toResponse = <T extends KeyRow>(k: T) => ({ ...k, scopes: parseScopes(k.scopes) });

function assertName(name: unknown): string {
  if (typeof name !== 'string' || !name.trim()) {
    throw new HttpError(400, '名前は必須です');
  }
  const trimmed = name.trim();
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new HttpError(400, `名前は${MAX_NAME_LENGTH}文字以内で入力してください`);
  }
  return trimmed;
}

/**
 * 要求スコープの検証。**発行者の role で行使できないスコープは拒む**。
 *
 * 実行時の権威は writeGuard / requireAdmin 側にあるので、ここを通しても権限は
 * 広がらない。それでも弾くのは、通してしまうと「権限を付けたのに必ず 403 になる
 * キー」ができ、利用者から見て原因の切り分けが難しくなるため。
 */
function assertScopes(raw: unknown, role: string): string {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new HttpError(400, 'スコープを1つ以上選択してください');
  }
  const unknown = raw.filter((s) => !isApiScope(s));
  if (unknown.length > 0) {
    throw new HttpError(400, `不明なスコープです: ${unknown.join(', ')}`);
  }
  const grantable = new Set(grantableScopesFor(role));
  const denied = raw.filter((s) => !grantable.has(s));
  if (denied.length > 0) {
    throw new HttpError(400, `このアカウントでは付与できないスコープです: ${denied.join(', ')}`);
  }
  return serializeScopes(raw);
}

/**
 * 自分のキーを1件引く。**userId で必ず絞る**ので他人のキーは「見つからない」
 * （403 ではなく 404 にして、他人のキー ID の存在を漏らさない）。
 *
 * Express 5 の型では params が string | string[] になり得るため文字列に絞ってから引く
 * （routes/export.ts と同じ理由）。
 */
function findOwnKey(db: PrismaClient, rawId: unknown, userId: string) {
  if (typeof rawId !== 'string') return Promise.resolve(null);
  return db.apiKey.findFirst({ where: { id: rawId, userId } });
}

function parseExpiresAt(raw: unknown): Date | null {
  if (raw === undefined || raw === null) return null;
  const days = Number(raw);
  if (!Number.isInteger(days) || days <= 0 || days > MAX_EXPIRES_DAYS) {
    throw new HttpError(400, `有効期限は1〜${MAX_EXPIRES_DAYS}日で指定してください`);
  }
  return new Date(Date.now() + days * 86_400_000);
}

export function createApiKeysRouter(db: PrismaClient): Router {
  const router = Router();
  // /api/auth はグローバル requireAuth より前に登録されるため、ここで自前適用する
  // （付け忘れると無認証で他人のキーを発行できる穴になる）。
  // これは Cookie 専用の認証なので、API キーではこのルータへ到達できない
  const requireAuth = createRequireAuth(db);

  router.get(
    '/api-keys',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const keys = await db.apiKey.findMany({
        where: { userId },
        select: KEY_SELECT,
        orderBy: { createdAt: 'desc' }
      });
      res.json({
        keys: keys.map(toResponse),
        // role の対応表をフロントへ複製させないため、付与可能なスコープはサーバーが返す
        grantableScopes: grantableScopesFor(req.user?.role ?? '')
      });
    })
  );

  router.post(
    '/api-keys',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const name = assertName(req.body?.name);
      const scopes = assertScopes(req.body?.scopes, req.user?.role ?? '');
      const expiresAt = parseExpiresAt(req.body?.expiresInDays);

      const { token, tokenHash, prefix } = generateApiKeyToken();
      const key = await db.apiKey.create({
        data: { userId, name, tokenHash, prefix, scopes, expiresAt },
        select: KEY_SELECT
      });

      // **生トークンを返すのはここだけ**。以降は prefix しか見せられない
      res.status(201).json({ key: toResponse(key), token });
    })
  );

  router.patch(
    '/api-keys/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const name = assertName(req.body?.name);
      // 自分のキーだけを対象にする（他人のキーは見つからない = 404 で存在を伏せる）
      const existing = await findOwnKey(db, req.params.id, userId);
      if (!existing) throw new HttpError(404, 'API キーが見つかりません');

      const key = await db.apiKey.update({
        where: { id: existing.id },
        data: { name },
        select: KEY_SELECT
      });
      res.json(toResponse(key));
    })
  );

  router.delete(
    '/api-keys/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const existing = await findOwnKey(db, req.params.id, userId);
      if (!existing) throw new HttpError(404, 'API キーが見つかりません');

      await db.apiKey.delete({ where: { id: existing.id } });
      // 検証結果はキャッシュされるので、捨てないと最大 CACHE_TTL_MS のあいだ通ってしまう
      invalidateApiKey(existing.tokenHash);
      res.json({ success: true });
    })
  );

  return router;
}

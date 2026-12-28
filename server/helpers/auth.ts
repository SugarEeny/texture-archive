import { hash, verify } from '@node-rs/argon2';
import { randomBytes } from 'crypto';
import type { PrismaClient } from './prismaClient';
import type { RequestHandler, Request } from 'express';
import { logger } from './logger';
import {
  forwardedProtoIsHttps,
  isSameHostOrigin,
  parseCookieSecureMode,
  type CookieSecureMode
} from './requestOrigin';

export const COOKIE_NAME = 'ta_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REFRESH_THRESHOLD_MS = 23 * 24 * 60 * 60 * 1000;

/** SQLite は Prisma enum 非対応のため User.role は String。値域の検証はここに集約する */
export const USER_ROLES = ['admin', 'user'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}

export function hashPassword(plain: string): Promise<string> {
  return hash(plain);
}

export function verifyPassword(plain: string, stored: string): Promise<boolean> {
  return verify(stored, plain);
}

function newSessionId(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * セッションに保存する IP。
 *
 * X-Forwarded-For を無条件に採用すると攻撃者が任意の値を詐称できるため、
 * Express の `trust proxy` 設定を尊重する req.ip を使う（server/index.ts で
 * TRUST_PROXY 環境変数から設定する）。レートリミッタのキーとも情報源が揃う。
 */
function getIp(req: Request): string | undefined {
  return req.ip ?? req.socket?.remoteAddress ?? undefined;
}

export async function createSession(
  db: PrismaClient,
  userId: string,
  req: Request
): Promise<{ id: string; expiresAt: Date }> {
  const id = newSessionId();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.session.create({
    data: {
      id,
      userId,
      expiresAt,
      userAgent: req.headers['user-agent'] ?? null,
      ip: getIp(req) ?? null
    }
  });
  return { id, expiresAt };
}

export async function validateSession(
  db: PrismaClient,
  sessionId: string
): Promise<{
  user: { id: string; username: string; role: string };
  session: { id: string };
  refreshed: boolean;
} | null> {
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: { user: true }
  });
  if (!session) return null;

  const now = Date.now();
  if (session.expiresAt.getTime() <= now) {
    await db.session.delete({ where: { id: sessionId } }).catch(() => undefined);
    return null;
  }

  // 無効化されたユーザーは既存セッションが生きていても弾く（セッションも掃除する）
  if (session.user.disabledAt) {
    await db.session.deleteMany({ where: { userId: session.userId } }).catch(() => undefined);
    return null;
  }

  const remainingMs = session.expiresAt.getTime() - now;
  const refreshed = remainingMs < REFRESH_THRESHOLD_MS;
  if (refreshed) {
    await db.session.update({
      where: { id: sessionId },
      data: { expiresAt: new Date(now + SESSION_TTL_MS), lastAccessedAt: new Date() }
    });
  } else {
    await db.session.update({
      where: { id: sessionId },
      data: { lastAccessedAt: new Date() }
    });
  }

  // passwordHash を req.user に載せないため、ここで明示的に pick する
  // （include: { user: true } の実体は User 行全体なので、そのまま返すと漏洩経路になる）
  const { id, username, role } = session.user;
  return { user: { id, username, role }, session: { id: session.id }, refreshed };
}

export async function deleteSession(db: PrismaClient, sessionId: string): Promise<void> {
  await db.session.delete({ where: { id: sessionId } }).catch(() => undefined);
}

export async function deleteAllUserSessions(db: PrismaClient, userId: string): Promise<void> {
  await db.session.deleteMany({ where: { userId } });
}

/**
 * セッション Cookie の Secure の方針（`COOKIE_SECURE` と NODE_ENV から決まる）。
 *
 * - always: 常に付ける（`COOKIE_SECURE=true`）
 * - never: 付けない（`COOKIE_SECURE=false`、開発の既定）。信頼できるネットワーク内に限ること
 * - auto: HTTPS で来た要求にだけ付ける（本番の既定）。LAN の素の HTTP
 *   （`http://192.168.x.x:7842`）と Tailscale serve の HTTPS を同じ構成で両立できる。
 *   ブラウザは Secure 付き Cookie を非 HTTPS オリジンで破棄するため、本番で常に付けると
 *   LAN の HTTP ではログインが延々と失敗する
 *
 * 解釈できない値は既定へ倒す（打ち間違いで意図せず Secure が外れるのを防ぐ）。
 */
export function getCookieSecureMode(): CookieSecureMode {
  return parseCookieSecureMode(process.env.COOKIE_SECURE, process.env.NODE_ENV);
}

export function getCookieOptions(expiresAt: Date, req: Request) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: resolveCookieSecure(req),
    path: '/',
    expires: expiresAt
  };
}

function resolveCookieSecure(req: Request): boolean {
  const mode = getCookieSecureMode();
  if (mode === 'always') return true;
  if (mode === 'never') return false;
  // X-Forwarded-Proto は trust proxy を通さず、この判定のためだけに生で読む。
  // これで決まるのはその応答の Set-Cookie の Secure だけで、嘘の https を名乗っても
  // 送った本人の Cookie が HTTP で捨てられるだけ（他人の要求には影響しない）。
  // TRUST_PROXY を有効にするとログイン回数制限の IP まで偽装を受け入れてしまうので、
  // そちらは触らない
  return req.secure || forwardedProtoIsHttps(req.headers['x-forwarded-proto']);
}

export function createRequireAuth(db: PrismaClient): RequestHandler {
  return async (req, res, next) => {
    // 前段の createApiKeyAuth が API キーで認証済みなら Cookie を見ない。
    // ここで Cookie を要求すると、Cookie を運べないクライアント
    // （フォトフレーム / Chrome 拡張）が構造的に通れなくなる
    if (req.user) {
      next();
      return;
    }
    const sessionId: string | undefined = req.cookies?.[COOKIE_NAME];
    if (!sessionId) {
      res.status(401).json({ error: '認証が必要です' });
      return;
    }
    const result = await validateSession(db, sessionId);
    if (!result) {
      res.status(401).json({ error: '認証が必要です' });
      return;
    }
    if (result.refreshed) {
      const updatedSession = await db.session.findUnique({ where: { id: result.session.id } });
      if (updatedSession) {
        res.cookie(COOKIE_NAME, result.session.id, getCookieOptions(updatedSession.expiresAt, req));
      }
    }
    req.user = result.user;
    req.session = result.session;
    next();
  };
}

/**
 * admin ロール必須のガード。requireAuth の**後**に置くこと（req.user を前提にする）。
 * フロントで導線を隠すだけでは不十分（全 API は apiFetch で直接叩ける）なため、
 * 書き込み系ルートはサーバー側でこのガードを通す。
 */
export function createRequireAdmin(): RequestHandler {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: '認証が必要です' });
      return;
    }
    if (req.user.role !== 'admin') {
      res.status(403).json({ error: 'この操作には管理者権限が必要です' });
      return;
    }
    next();
  };
}

/**
 * `ALLOWED_ORIGIN` の値をオリジンの配列にする。
 *
 * カンマ区切りで複数指定できる（`https://ta.example.com,chrome-extension://abcdef...`）。
 * ブラウザ拡張を足すために複数指定が要る — 拡張の Origin は `chrome-extension://<id>` で
 * 固定の1つとは一致しないため、単一指定のままでは CORS で落ちる。
 *
 * 空文字・空白だけの要素は捨てる。全部捨てた結果が空なら「未設定」と同じ扱い
 * （＝オリジン検証を行わない）に倒す。`ALLOWED_ORIGIN=,` のような設定ミスで
 * 「何も許可しない」側へ倒れると、全リクエストが 403 になって原因が分かりにくい。
 */
export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function createOriginCheck(allowed?: string | readonly string[]): RequestHandler {
  const allowedOrigins =
    typeof allowed === 'string' ? parseAllowedOrigins(allowed) : [...(allowed ?? [])];
  const hasList = allowedOrigins.length > 0;
  const isProduction = process.env.NODE_ENV === 'production';
  // 本番ではリストが空でも「届いたホストと同じ Origin」だけは通す（下の検査）ので無効にならない。
  // 開発でリストが空のときだけ検査しない: vite の proxy は changeOrigin: true で
  // Host と Origin が食い違うため
  const skipCheck = !hasList && !isProduction;
  if (skipCheck) {
    logger.warn('auth', 'origin_check_disabled_allowed_origin_unset');
  }
  return (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') {
      next();
      return;
    }
    // API キー認証は CSRF の対象外。ブラウザは Authorization ヘッダーを自動添付しないので
    // 「利用者の意図しないリクエストに資格情報が乗る」という CSRF の前提が成立しない。
    // 加えて Chrome 拡張の Origin は chrome-extension://... で ALLOWED_ORIGIN と
    // 一致しないため、免除しないと拡張からの書き込みが構造的に不可能になる
    if (req.apiKey) {
      next();
      return;
    }
    const origin = req.headers.origin;
    if (!origin) {
      next();
      return;
    }
    if (skipCheck) {
      next();
      return;
    }
    // リストに無くても、アクセスに使われたホストと同じ Origin なら同一サイトからの要求。
    // 生の Host ヘッダーを使う（req.host は trust proxy を通すので使わない）
    if (!allowedOrigins.includes(origin) && !isSameHostOrigin(origin, req.headers.host)) {
      logger.warn('auth', 'origin_rejected', { origin, host: req.headers.host });
      res.status(403).json({ error: '不正なオリジンです' });
      return;
    }
    next();
  };
}

interface RateLimitOptions {
  max?: number;
  windowMs?: number;
}

/** テスト専用: ストアの保持件数（掃除が効いているかの検証用） */
const limiterStores = new WeakMap<RequestHandler, Map<string, unknown>>();
export function rateLimiterSizeForTest(limiter: RequestHandler): number {
  return limiterStores.get(limiter)?.size ?? 0;
}

/**
 * ログイン試行のレート制限。
 *
 * IP だけでカウントすると、攻撃者が IP を変えるだけで無制限に試行できる。
 * **IP 別とユーザー名別の両方**でカウントし、どちらかが上限に達したら弾く。
 *
 * ストアはプロセス内 Map なので、期限切れエントリを掃除しないと無限に成長する
 * （サーバー再起動でリセットされる点は許容。DB 永続化は将来の検討事項）。
 */
export function createLoginRateLimiter(options: RateLimitOptions = {}): RequestHandler {
  const max = options.max ?? 5;
  const windowMs = options.windowMs ?? 15 * 60 * 1000;
  const store = new Map<string, { count: number; resetAt: number }>();
  let lastSweep = 0;

  /** 期限切れを掃除する。毎リクエストでは走らせず window 間隔で間引く */
  const sweep = (now: number) => {
    if (now - lastSweep < windowMs) return;
    lastSweep = now;
    for (const [k, v] of store) {
      if (v.resetAt <= now) store.delete(k);
    }
  };

  /** 1つのキーを1回分カウントする。上限に達していれば残り秒数を返す */
  const hit = (key: string, now: number): number | null => {
    const entry = store.get(key);
    if (!entry || entry.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + windowMs });
      return null;
    }
    if (entry.count >= max) return Math.ceil((entry.resetAt - now) / 1000);
    entry.count += 1;
    return null;
  };

  const limiter: RequestHandler = (req, res, next) => {
    const now = Date.now();
    sweep(now);

    const username = typeof req.body?.username === 'string' ? req.body.username : null;
    const keys = [`ip:${req.ip ?? 'unknown'}`];
    // ユーザー名別のキーも見る（IP を変えた総当たりを防ぐ）
    if (username) keys.push(`user:${username}`);

    // 片方だけ上限でも弾く。ただし両方のカウンタは進めたいので先に全部 hit する
    const retryAfters = keys.map((k) => hit(k, now)).filter((v): v is number => v !== null);
    if (retryAfters.length > 0) {
      const retryAfter = Math.max(...retryAfters);
      res.set('Retry-After', String(retryAfter));
      logger.warn('auth', 'login_rate_limited', { keys, retryAfter });
      res.status(429).json({ error: 'ログイン試行回数が多すぎます。しばらく後にお試しください。' });
      return;
    }
    next();
  };

  limiterStores.set(limiter, store);
  return limiter;
}

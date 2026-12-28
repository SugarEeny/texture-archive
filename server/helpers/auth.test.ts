// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createDb } from './prismaClient';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';
import {
  hashPassword,
  verifyPassword,
  createSession,
  validateSession,
  deleteSession,
  deleteAllUserSessions,
  createRequireAuth,
  createRequireAdmin,
  createOriginCheck,
  parseAllowedOrigins,
  createLoginRateLimiter,
  rateLimiterSizeForTest,
  isValidRole,
  getCookieSecureMode,
  getCookieOptions,
  COOKIE_NAME,
  SESSION_TTL_MS
} from './auth';

// 共有 test.db は使わない: 本ファイルは user を deleteMany するため、ContentProgress /
// ContentBookmark が userId を持つ段階2以降、共有 DB を使う他テストの行を FK Cascade で
// 巻き込んで恒常 flaky になる（.claude/rules/testing.md の numbered DB 運用）
const testDbPath = path.resolve(__dirname, '../../prisma/test37.db');
const db = createDb(`file:${testDbPath}`);

let testUserId: string;

beforeEach(async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
  const user = await db.user.create({
    data: { username: 'testuser', passwordHash: 'dummy' }
  });
  testUserId = user.id;
});

afterEach(async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
});

// ──────────────────────────────────────────────
// hashPassword / verifyPassword
// ──────────────────────────────────────────────

describe('hashPassword / verifyPassword', () => {
  it('ハッシュ化したパスワードを正しく検証できる', async () => {
    const hash = await hashPassword('secret');
    expect(await verifyPassword('secret', hash)).toBe(true);
  });

  it('誤ったパスワードは false を返す', async () => {
    const hash = await hashPassword('secret');
    expect(await verifyPassword('wrong', hash)).toBe(false);
  });

  it('生成されるハッシュは毎回異なる', async () => {
    const h1 = await hashPassword('same');
    const h2 = await hashPassword('same');
    expect(h1).not.toBe(h2);
  });
});

// ──────────────────────────────────────────────
// createSession / validateSession / deleteSession
// ──────────────────────────────────────────────

describe('createSession', () => {
  it('Session レコードを作成し id と expiresAt を返す', async () => {
    const req = { headers: {}, socket: { remoteAddress: '127.0.0.1' } } as unknown as Request;
    const result = await createSession(db, testUserId, req);
    expect(result.id).toBeTruthy();
    expect(result.expiresAt).toBeInstanceOf(Date);
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
    const session = await db.session.findUnique({ where: { id: result.id } });
    expect(session).not.toBeNull();
    expect(session?.userId).toBe(testUserId);
  });

  it('expiresAt は約 30 日後である', async () => {
    const req = { headers: {}, socket: { remoteAddress: null } } as unknown as Request;
    const before = Date.now();
    const { expiresAt } = await createSession(db, testUserId, req);
    const after = Date.now();
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + thirtyDays - 1000);
    expect(expiresAt.getTime()).toBeLessThanOrEqual(after + thirtyDays + 1000);
  });
});

describe('validateSession', () => {
  it('有効なセッション ID に対してユーザーとセッションを返す', async () => {
    const req = { headers: {}, socket: { remoteAddress: '127.0.0.1' } } as unknown as Request;
    const { id } = await createSession(db, testUserId, req);
    const result = await validateSession(db, id);
    expect(result).not.toBeNull();
    expect(result?.user.id).toBe(testUserId);
    expect(result?.session.id).toBe(id);
  });

  it('存在しないセッション ID は null を返す', async () => {
    const result = await validateSession(db, 'nonexistent');
    expect(result).toBeNull();
  });

  it('期限切れセッションは null を返しレコードを削除する', async () => {
    const expired = new Date(Date.now() - 1000);
    const session = await db.session.create({
      data: { id: 'expiredId', userId: testUserId, expiresAt: expired }
    });
    const result = await validateSession(db, session.id);
    expect(result).toBeNull();
    const check = await db.session.findUnique({ where: { id: session.id } });
    expect(check).toBeNull();
  });

  it('残り 23 日未満のセッションは refreshed=true を返す', async () => {
    const soonExpiry = new Date(Date.now() + 22 * 24 * 60 * 60 * 1000);
    const session = await db.session.create({
      data: { id: 'nearExpiry', userId: testUserId, expiresAt: soonExpiry }
    });
    const result = await validateSession(db, session.id);
    expect(result?.refreshed).toBe(true);
    const updated = await db.session.findUnique({ where: { id: session.id } });
    expect(updated!.expiresAt.getTime()).toBeGreaterThan(soonExpiry.getTime());
  });

  it('残り 23 日以上のセッションは refreshed=false を返す', async () => {
    const req = { headers: {}, socket: { remoteAddress: null } } as unknown as Request;
    const { id } = await createSession(db, testUserId, req);
    const result = await validateSession(db, id);
    expect(result?.refreshed).toBe(false);
  });
});

describe('deleteSession', () => {
  it('指定した Session レコードを削除する', async () => {
    const req = { headers: {}, socket: { remoteAddress: null } } as unknown as Request;
    const { id } = await createSession(db, testUserId, req);
    await deleteSession(db, id);
    const check = await db.session.findUnique({ where: { id } });
    expect(check).toBeNull();
  });

  it('存在しない ID を渡してもエラーにならない', async () => {
    await expect(deleteSession(db, 'ghost')).resolves.not.toThrow();
  });
});

describe('deleteAllUserSessions', () => {
  it('該当ユーザーの Session を全件削除する', async () => {
    const req = { headers: {}, socket: { remoteAddress: null } } as unknown as Request;
    await createSession(db, testUserId, req);
    await createSession(db, testUserId, req);
    await deleteAllUserSessions(db, testUserId);
    const count = await db.session.count({ where: { userId: testUserId } });
    expect(count).toBe(0);
  });
});

// ──────────────────────────────────────────────
// createRequireAuth middleware
// ──────────────────────────────────────────────

describe('createRequireAuth', () => {
  const requireAuth = createRequireAuth(db);

  it('Cookie が無い場合は 401 を返す', async () => {
    const req = { cookies: {} } as unknown as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    await requireAuth(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('既に認証済み（API キー）なら Cookie を見ずに素通しする', async () => {
    // createApiKeyAuth が前段で req.user を載せる。ここで Cookie を要求すると
    // Cookie を持てないクライアント（フォトフレーム / 拡張）が一切通らなくなる
    const req = {
      cookies: {},
      user: { id: 'x', username: 'x', role: 'user' }
    } as unknown as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    await requireAuth(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('無効な Cookie の場合は 401 を返す', async () => {
    const req = { cookies: { [COOKIE_NAME]: 'invalid' } } as unknown as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    await requireAuth(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('有効な Cookie の場合は req.user を設定して next() を呼ぶ', async () => {
    const mockReq = { headers: {}, socket: { remoteAddress: null } } as unknown as Request;
    const { id } = await createSession(db, testUserId, mockReq);
    const req = {
      cookies: { [COOKIE_NAME]: id },
      res: undefined
    } as unknown as Request;
    const res = {
      cookie: vi.fn(),
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    await requireAuth(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.user).toBeDefined();
    expect(req.user?.id).toBe(testUserId);
  });

  it('req.user に role を載せる', async () => {
    const mockReq = { headers: {}, socket: { remoteAddress: null } } as unknown as Request;
    const { id } = await createSession(db, testUserId, mockReq);
    const req = { cookies: { [COOKIE_NAME]: id } } as unknown as Request;
    const res = {
      cookie: vi.fn(),
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    await requireAuth(req, res, next);
    expect(next).toHaveBeenCalled();
    // schema の @default("user") がそのまま流れてくる
    expect(req.user?.role).toBe('user');
  });

  // 無効化したユーザーはセッションが生き残っていてもアクセスできない。
  // 「無効化＋完全削除の両方を提供する」方針のうち、無効化側の実効性を担保する
  it('disabledAt が立ったユーザーのセッションは 401 になる', async () => {
    const mockReq = { headers: {}, socket: { remoteAddress: null } } as unknown as Request;
    const { id } = await createSession(db, testUserId, mockReq);
    await db.user.update({ where: { id: testUserId }, data: { disabledAt: new Date() } });

    const req = { cookies: { [COOKIE_NAME]: id } } as unknown as Request;
    const res = {
      cookie: vi.fn(),
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    await requireAuth(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});

// ──────────────────────────────────────────────
// createRequireAdmin middleware
// ──────────────────────────────────────────────

describe('createRequireAdmin', () => {
  const requireAdmin = createRequireAdmin();

  const makeRes = () =>
    ({ status: vi.fn().mockReturnThis(), json: vi.fn() }) as unknown as Response;

  it('role が admin なら next() を呼ぶ', () => {
    const req = { user: { id: 'u1', username: 'a', role: 'admin' } } as unknown as Request;
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;
    requireAdmin(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('role が user なら 403 を返す', () => {
    const req = { user: { id: 'u1', username: 'a', role: 'user' } } as unknown as Request;
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;
    requireAdmin(req, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('req.user が無い場合は 401 を返す', () => {
    const req = {} as unknown as Request;
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;
    requireAdmin(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});

// ──────────────────────────────────────────────
// isValidRole
// ──────────────────────────────────────────────

describe('isValidRole', () => {
  it('admin / user を受け入れる', () => {
    expect(isValidRole('admin')).toBe(true);
    expect(isValidRole('user')).toBe(true);
  });

  it('それ以外は拒否する', () => {
    expect(isValidRole('superadmin')).toBe(false);
    expect(isValidRole('')).toBe(false);
    expect(isValidRole(undefined)).toBe(false);
    expect(isValidRole(123)).toBe(false);
  });
});

// ──────────────────────────────────────────────
// createOriginCheck middleware
// ──────────────────────────────────────────────

describe('createOriginCheck', () => {
  const originCheck = createOriginCheck('http://localhost:5173');

  it('GET リクエストは Origin チェックをスキップする', () => {
    const req = { method: 'GET', headers: { origin: 'http://evil.example' } } as unknown as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    originCheck(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('API キー認証のリクエストは Origin チェックを免除する', () => {
    // Bearer トークンはブラウザが自動添付しないので CSRF の対象外。加えて
    // Chrome 拡張の Origin は chrome-extension://... で ALLOWED_ORIGIN と一致せず、
    // 免除しないと拡張からの書き込みが構造的に不可能になる
    const req = {
      method: 'POST',
      headers: { origin: 'chrome-extension://abcdefghijklmnop' },
      apiKey: { id: 'k1', scopes: ['contents:write'], via: 'header' }
    } as unknown as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    originCheck(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('HEAD リクエストは Origin チェックをスキップする', () => {
    const req = {
      method: 'HEAD',
      headers: { origin: 'http://evil.example' }
    } as unknown as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    originCheck(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('POST で正しい Origin は next() を呼ぶ', () => {
    const req = {
      method: 'POST',
      headers: { origin: 'http://localhost:5173' }
    } as unknown as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    originCheck(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('POST で不正な Origin は 403 を返す', () => {
    const req = {
      method: 'POST',
      headers: { origin: 'http://evil.example' }
    } as unknown as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    originCheck(req, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('POST で Origin ヘッダ無しは next() を呼ぶ（同一オリジン curl 等を許容）', () => {
    const req = { method: 'POST', headers: {} } as unknown as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    originCheck(req, res, next);
    expect(next).toHaveBeenCalled();
  });
});

// ──────────────────────────────────────────────
// createLoginRateLimiter middleware
// ──────────────────────────────────────────────

describe('createLoginRateLimiter', () => {
  it('閾値未満は next() を呼ぶ', () => {
    const limiter = createLoginRateLimiter({ max: 3, windowMs: 60_000 });
    const next = vi.fn() as unknown as NextFunction;
    const req = { ip: '10.0.0.1' } as unknown as Request;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      set: vi.fn()
    } as unknown as Response;
    limiter(req, res, next);
    limiter(req, res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(res.status).not.toHaveBeenCalled();
  });

  it('閾値到達後は 429 を返す', () => {
    const limiter = createLoginRateLimiter({ max: 2, windowMs: 60_000 });
    const next = vi.fn() as unknown as NextFunction;
    const req = { ip: '10.0.0.2' } as unknown as Request;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      set: vi.fn()
    } as unknown as Response;
    limiter(req, res, next); // 1
    limiter(req, res, next); // 2 ← 閾値に達する
    limiter(req, res, next); // 3 → 429
    expect(next).toHaveBeenCalledTimes(2);
    expect(res.status).toHaveBeenCalledWith(429);
  });

  it('異なる IP は別々にカウントする', () => {
    const limiter = createLoginRateLimiter({ max: 1, windowMs: 60_000 });
    const next = vi.fn() as unknown as NextFunction;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      set: vi.fn()
    } as unknown as Response;
    const req1 = { ip: '10.0.0.10' } as unknown as Request;
    const req2 = { ip: '10.0.0.11' } as unknown as Request;
    limiter(req1, res, next); // IP1: 1 → ok
    limiter(req2, res, next); // IP2: 1 → ok
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('window 経過後はリセットされる', () => {
    vi.useFakeTimers();
    const limiter = createLoginRateLimiter({ max: 1, windowMs: 1_000 });
    const next = vi.fn() as unknown as NextFunction;
    const req = { ip: '10.0.0.20' } as unknown as Request;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      set: vi.fn()
    } as unknown as Response;
    limiter(req, res, next); // 1 → ok
    limiter(req, res, next); // 2 → 429
    vi.advanceTimersByTime(1_001);
    limiter(req, res, next); // window リセット → ok
    expect(next).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});

// ──────────────────────────────────────────────
// COOKIE_NAME / SESSION_TTL_MS exports
// ──────────────────────────────────────────────

describe('getCookieSecureMode / getCookieOptions', () => {
  const original = { node: process.env.NODE_ENV, cookie: process.env.COOKIE_SECURE };
  const expires = new Date('2026-01-01T00:00:00.000Z');

  const setEnv = (nodeEnv: string | undefined, cookieSecure: string | undefined) => {
    if (nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = nodeEnv;
    if (cookieSecure === undefined) delete process.env.COOKIE_SECURE;
    else process.env.COOKIE_SECURE = cookieSecure;
  };
  const reqOf = (headers: Record<string, string> = {}, secure = false) =>
    ({ headers, secure }) as unknown as Request;

  afterEach(() => setEnv(original.node, original.cookie));

  it('既定は production のとき auto、それ以外は never', () => {
    setEnv('production', undefined);
    expect(getCookieSecureMode()).toBe('auto');
    setEnv('development', undefined);
    expect(getCookieSecureMode()).toBe('never');
  });

  it('auto は HTTPS で来た要求（X-Forwarded-Proto / req.secure）にだけ Secure を付ける', () => {
    // LAN の素の HTTP では Secure 付きだとブラウザが Cookie を捨ててログインできない
    setEnv('production', undefined);
    expect(getCookieOptions(expires, reqOf()).secure).toBe(false);
    expect(getCookieOptions(expires, reqOf({ 'x-forwarded-proto': 'https' })).secure).toBe(true);
    expect(getCookieOptions(expires, reqOf({ 'x-forwarded-proto': 'http' })).secure).toBe(false);
    expect(getCookieOptions(expires, reqOf({}, true)).secure).toBe(true);
  });

  it('COOKIE_SECURE=true（always）は HTTP の要求でも Secure', () => {
    setEnv('development', 'true');
    expect(getCookieOptions(expires, reqOf()).secure).toBe(true);
    setEnv('production', '1');
    expect(getCookieOptions(expires, reqOf()).secure).toBe(true);
  });

  it('COOKIE_SECURE=false（never）は HTTPS の要求でも Secure を付けない', () => {
    setEnv('production', 'false');
    expect(getCookieOptions(expires, reqOf({ 'x-forwarded-proto': 'https' }, true)).secure).toBe(
      false
    );
  });

  it('大文字・前後の空白を許容し、解釈できない値は既定（auto）へ倒す', () => {
    setEnv('production', ' FALSE ');
    expect(getCookieSecureMode()).toBe('never');
    setEnv('production', 'Flase');
    expect(getCookieSecureMode()).toBe('auto');
  });

  it('getCookieOptions が secure 以外の属性を常に維持する', () => {
    setEnv('production', 'false');
    expect(getCookieOptions(expires, reqOf())).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      expires
    });
  });
});

describe('定数エクスポート', () => {
  it('COOKIE_NAME は文字列', () => {
    expect(typeof COOKIE_NAME).toBe('string');
  });

  it('SESSION_TTL_MS は 30 日', () => {
    expect(SESSION_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });
});

// ──────────────────────────────────────────────
// createLoginRateLimiter の強化（段階5）
// ──────────────────────────────────────────────

describe('createLoginRateLimiter（ユーザー名別ロック）', () => {
  const makeReq = (ip: string, username?: string) =>
    ({ ip, body: username ? { username } : {} }) as unknown as Request;
  const makeRes = () =>
    ({
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      set: vi.fn()
    }) as unknown as Response;

  // IP を変えれば無制限に試行できてしまうため、ユーザー名でもカウントする
  it('同一ユーザー名への失敗は IP を変えてもロックされる', () => {
    const limiter = createLoginRateLimiter({ max: 3 });
    for (let i = 0; i < 3; i++) {
      const next = vi.fn() as unknown as NextFunction;
      limiter(makeReq(`10.0.0.${i}`, 'victim'), makeRes(), next);
      expect(next).toHaveBeenCalled();
    }

    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;
    limiter(makeReq('10.0.0.99', 'victim'), res, next);
    expect(res.status).toHaveBeenCalledWith(429);
    expect(next).not.toHaveBeenCalled();
  });

  it('別ユーザー名は独立してカウントされる', () => {
    const limiter = createLoginRateLimiter({ max: 2 });
    for (let i = 0; i < 2; i++) {
      limiter(makeReq('10.0.0.1', 'alice'), makeRes(), vi.fn() as unknown as NextFunction);
    }
    // alice はロック済み。bob は別 IP なら通る
    const next = vi.fn() as unknown as NextFunction;
    limiter(makeReq('10.0.1.1', 'bob'), makeRes(), next);
    expect(next).toHaveBeenCalled();
  });

  it('username が無いリクエストは IP のみでカウントする', () => {
    const limiter = createLoginRateLimiter({ max: 2 });
    for (let i = 0; i < 2; i++) {
      limiter(makeReq('10.0.2.1'), makeRes(), vi.fn() as unknown as NextFunction);
    }
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;
    limiter(makeReq('10.0.2.1'), res, next);
    expect(res.status).toHaveBeenCalledWith(429);
    expect(next).not.toHaveBeenCalled();
  });

  // プロセス内 Map が無限に成長しないこと
  it('window 経過したエントリは掃除される', () => {
    const limiter = createLoginRateLimiter({ max: 5, windowMs: 10 });
    for (let i = 0; i < 50; i++) {
      limiter(makeReq(`10.1.0.${i}`, `u${i}`), makeRes(), vi.fn() as unknown as NextFunction);
    }
    expect(rateLimiterSizeForTest(limiter)).toBeGreaterThan(0);

    vi.useFakeTimers();
    vi.advanceTimersByTime(1000);
    // 期限切れ後の新規リクエストで掃除が走る
    limiter(makeReq('10.2.0.1', 'fresh'), makeRes(), vi.fn() as unknown as NextFunction);
    vi.useRealTimers();

    // 50件が残り続けない（掃除された分だけ小さくなる）
    expect(rateLimiterSizeForTest(limiter)).toBeLessThan(50);
  });
});

describe('parseAllowedOrigins', () => {
  it('カンマ区切りを配列にし、前後の空白を落とす', () => {
    expect(parseAllowedOrigins('https://a.example.com, chrome-extension://abc')).toEqual([
      'https://a.example.com',
      'chrome-extension://abc'
    ]);
  });

  it('未設定・空文字は空配列', () => {
    expect(parseAllowedOrigins(undefined)).toEqual([]);
    expect(parseAllowedOrigins('')).toEqual([]);
  });

  it('空の要素は捨てる', () => {
    // `ALLOWED_ORIGIN=,` のような設定ミスで「何も許可しない」側へ倒れると
    // 全リクエストが 403 になって原因が分かりにくい。未設定と同じ扱いに寄せる
    expect(parseAllowedOrigins(',')).toEqual([]);
    expect(parseAllowedOrigins('https://a.example.com,,')).toEqual(['https://a.example.com']);
    expect(parseAllowedOrigins('   ')).toEqual([]);
  });
});

describe('createOriginCheck — 複数オリジン', () => {
  const multi = createOriginCheck('http://localhost:5173,chrome-extension://abcdefghijklmnop');

  const run = (origin: string | undefined) => {
    const req = { method: 'POST', headers: origin ? { origin } : {} } as unknown as Request;
    let status = 0;
    const res = {
      status(code: number) {
        status = code;
        return this;
      },
      json() {
        return this;
      }
    } as unknown as Response;
    let passed = false;
    multi(req, res, () => {
      passed = true;
    });
    return { passed, status };
  };

  it('列挙したオリジンはどれも通る', () => {
    expect(run('http://localhost:5173').passed).toBe(true);
    expect(run('chrome-extension://abcdefghijklmnop').passed).toBe(true);
  });

  it('列挙していないオリジンは 403', () => {
    // 拡張を1つ許したことで他の拡張まで通ってしまわないこと
    expect(run('chrome-extension://zzzzzzzzzzzzzzzz').status).toBe(403);
    expect(run('https://evil.example.com').status).toBe(403);
  });

  it('カンマ区切りの片方だけを名乗る前方一致では通らない', () => {
    expect(run('http://localhost:517').status).toBe(403);
    expect(run('http://localhost:5173,chrome-extension://abcdefghijklmnop').status).toBe(403);
  });
});

describe('createOriginCheck — 届いたホストと同じ Origin', () => {
  const original = process.env.NODE_ENV;
  afterEach(() => {
    if (original === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = original;
  });

  const run = (
    check: ReturnType<typeof createOriginCheck>,
    headers: Record<string, string>,
    extra: Record<string, unknown> = {}
  ) => {
    const req = { method: 'POST', headers, ...extra } as unknown as Request;
    let status = 0;
    const res = {
      status(code: number) {
        status = code;
        return this;
      },
      json() {
        return this;
      }
    } as unknown as Response;
    let passed = false;
    check(req, res, () => {
      passed = true;
    });
    return { passed, status };
  };

  it('本番・リスト空: Host と同じ Origin は通り、別ホストは 403', () => {
    process.env.NODE_ENV = 'production';
    const check = createOriginCheck();
    expect(
      run(check, { origin: 'http://192.168.1.10:7842', host: '192.168.1.10:7842' }).passed
    ).toBe(true);
    expect(run(check, { origin: 'https://nas.ts.net:8443', host: 'nas.ts.net:8443' }).passed).toBe(
      true
    );
    expect(run(check, { origin: 'http://evil.example', host: '192.168.1.10:7842' }).status).toBe(
      403
    );
    expect(run(check, { origin: 'http://evil.example' }).status).toBe(403);
  });

  it('本番・リストあり: リストの Origin はホストが違っても通る', () => {
    process.env.NODE_ENV = 'production';
    const check = createOriginCheck('https://ta.example.com');
    expect(run(check, { origin: 'https://ta.example.com', host: '10.0.0.5:7842' }).passed).toBe(
      true
    );
    expect(run(check, { origin: 'http://evil.example', host: '10.0.0.5:7842' }).status).toBe(403);
  });

  it('開発・リスト空は検査しない（vite proxy は Host と Origin が食い違う）', () => {
    process.env.NODE_ENV = 'development';
    const check = createOriginCheck();
    expect(run(check, { origin: 'http://localhost:5173', host: 'localhost:7842' }).passed).toBe(
      true
    );
  });

  it('本番でも GET・Origin 無し・API キーは従来どおり通る', () => {
    process.env.NODE_ENV = 'production';
    const check = createOriginCheck();
    expect(run(check, {}).passed).toBe(true);
    expect(
      run(
        check,
        { origin: 'chrome-extension://abc' },
        { apiKey: { id: 'k', scopes: [], via: 'header' } }
      ).passed
    ).toBe(true);
    const get = { method: 'GET', headers: { origin: 'http://evil.example' } } as unknown as Request;
    let passed = false;
    check(get, {} as Response, () => {
      passed = true;
    });
    expect(passed).toBe(true);
  });
});

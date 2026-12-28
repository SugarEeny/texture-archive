// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import path from 'path';
import { hashPassword, COOKIE_NAME } from '../../helpers/auth';
import { createAuthRouter } from './index';
import { errorHandler } from '../../middleware/errorHandler';
import type { RequestHandler } from 'express';

// user / session を無条件 deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test6.db');
const db = createDb(`file:${testDbPath}`);

// テスト用ノーオプ レートリミッター（テスト間で状態が蓄積しないよう）
const noopLimiter: RequestHandler = (_req, _res, next) => next();

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/auth', createAuthRouter(db, noopLimiter));
app.use(errorHandler);

beforeEach(async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
  const hash = await hashPassword('correctpass');
  await db.user.create({ data: { username: 'admin', passwordHash: hash, role: 'admin' } });
});

afterEach(async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
});

// ──────────────────────────────────────────────
// POST /api/auth/login
// ──────────────────────────────────────────────

describe('POST /api/auth/login', () => {
  it('正しい認証情報でログインでき Cookie が発行される', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'correctpass' });
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('admin');
    expect(res.body.user.role).toBe('admin');
    // 明示 pick を怠ると User 行全体（passwordHash 込み）が漏れる
    expect(res.body.user.passwordHash).toBeUndefined();
    const cookieHeader = res.headers['set-cookie'] as string | string[];
    const cookies = Array.isArray(cookieHeader) ? cookieHeader : [cookieHeader];
    expect(cookies.some((c: string) => c.startsWith(`${COOKIE_NAME}=`))).toBe(true);
  });

  it('無効化されたユーザーはログインできない', async () => {
    await db.user.update({ where: { username: 'admin' }, data: { disabledAt: new Date() } });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'correctpass' });
    expect(res.status).toBe(403);
  });

  it('Cookie に HttpOnly フラグが付いている', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'correctpass' });
    const cookieHeader = res.headers['set-cookie'] as string | string[];
    const cookies = Array.isArray(cookieHeader) ? cookieHeader : [cookieHeader];
    const sessionCookie = cookies.find((c: string) => c.startsWith(`${COOKIE_NAME}=`));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie!.toLowerCase()).toContain('httponly');
  });

  describe('Cookie の Secure（本番の既定 = auto）', () => {
    const original = { node: process.env.NODE_ENV, cookie: process.env.COOKIE_SECURE };
    beforeEach(() => {
      process.env.NODE_ENV = 'production';
      delete process.env.COOKIE_SECURE;
    });
    afterEach(() => {
      if (original.node === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = original.node;
      if (original.cookie === undefined) delete process.env.COOKIE_SECURE;
      else process.env.COOKIE_SECURE = original.cookie;
    });

    const sessionCookie = async (headers: Record<string, string>) => {
      const res = await request(app)
        .post('/api/auth/login')
        .set(headers)
        .send({ username: 'admin', password: 'correctpass' });
      const raw = res.headers['set-cookie'] as string | string[];
      return (Array.isArray(raw) ? raw : [raw]).find((c) => c.startsWith(`${COOKIE_NAME}=`)) ?? '';
    };

    it('X-Forwarded-Proto: https の要求には Secure が付く（Tailscale serve 経由）', async () => {
      expect(await sessionCookie({ 'X-Forwarded-Proto': 'https' })).toMatch(/;\s*Secure/i);
    });

    it('素の HTTP の要求には Secure が付かない（LAN 直結でも Cookie が捨てられない）', async () => {
      expect(await sessionCookie({})).not.toMatch(/;\s*Secure/i);
    });
  });

  it('パスワード誤りは 401 を返す', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'wrongpass' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBeDefined();
  });

  it('存在しないユーザー名は 401 を返す', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'nobody', password: 'correctpass' });
    expect(res.status).toBe(401);
  });

  it('username が無い場合は 400 を返す', async () => {
    const res = await request(app).post('/api/auth/login').send({ password: 'correctpass' });
    expect(res.status).toBe(400);
  });

  it('password が無い場合は 400 を返す', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'admin' });
    expect(res.status).toBe(400);
  });
});

// ──────────────────────────────────────────────
// GET /api/auth/me
// ──────────────────────────────────────────────

describe('GET /api/auth/me', () => {
  it('有効な Cookie で自分の情報を返す', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'admin', password: 'correctpass' });
    const res = await agent.get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('admin');
    expect(res.body.user.role).toBe('admin');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('Cookie 無しは 401 を返す', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });
});

// ──────────────────────────────────────────────
// POST /api/auth/logout
// ──────────────────────────────────────────────

describe('POST /api/auth/logout', () => {
  it('ログアウトで Cookie が削除され 200 を返す', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'admin', password: 'correctpass' });
    const res = await agent.post('/api/auth/logout');
    expect(res.status).toBe(200);
    const cookieHeader = res.headers['set-cookie'] as string | string[];
    const cookies = Array.isArray(cookieHeader) ? cookieHeader : [cookieHeader ?? ''];
    const sessionCookie = cookies.find((c: string) => c.startsWith(`${COOKIE_NAME}=`));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie!).toMatch(/Max-Age=0|Expires=.*1970/i);
  });

  it('ログアウト後は /me が 401 を返す', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'admin', password: 'correctpass' });
    await agent.post('/api/auth/logout');
    const res = await agent.get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('Cookie 無しで logout を叩いても 401 を返す', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(401);
  });
});

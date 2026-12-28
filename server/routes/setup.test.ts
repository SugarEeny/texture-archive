// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express, { type Express, type RequestHandler } from 'express';
import cookieParser from 'cookie-parser';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createSetupRouter } from './setup';
import { createAuthRouter } from './auth';
import { COOKIE_NAME } from '../helpers/auth';
import { ensureSetupToken, readSetupToken } from '../helpers/setupToken';
import { errorHandler } from '../middleware/errorHandler';

// user / session を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test65.db');
const db = createDb(`file:${testDbPath}`);

// レート制限はテスト間で状態が蓄積するため no-op を注入する
const noopLimiter: RequestHandler = (_req, _res, next) => next();

let dataDir: string;
let app: Express;

const clean = async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
};

beforeEach(async () => {
  await clean();
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-setup-route-'));
  app = express();
  app.use(cookieParser());
  app.use(express.json());
  app.use('/api/setup', createSetupRouter(db, dataDir, noopLimiter));
  // 発行された Cookie が実際にセッションとして通るかを確かめるために /me を同居させる
  app.use('/api/auth', createAuthRouter(db, noopLimiter));
  app.use(errorHandler);
});

afterEach(async () => {
  await clean();
  await fs.rm(dataDir, { recursive: true, force: true });
});

/** Set-Cookie からセッション Cookie を取り出す */
function sessionCookie(res: request.Response): string | undefined {
  const header = res.headers['set-cookie'] as string | string[] | undefined;
  const cookies = Array.isArray(header) ? header : [header ?? ''];
  return cookies.find((c) => c.startsWith(`${COOKIE_NAME}=`));
}

describe('GET /api/setup/status', () => {
  it('ユーザーが0人なら needsSetup: true', async () => {
    const res = await request(app).get('/api/setup/status');
    expect(res.status).toBe(200);
    expect(res.body.needsSetup).toBe(true);
  });

  it('ユーザーが居れば needsSetup: false', async () => {
    await db.user.create({ data: { username: 'existing', passwordHash: 'x', role: 'admin' } });
    const res = await request(app).get('/api/setup/status');
    expect(res.status).toBe(200);
    expect(res.body.needsSetup).toBe(false);
  });
});

describe('POST /api/setup', () => {
  it('正しいトークンで admin を作成しセッション Cookie を発行する', async () => {
    const token = await ensureSetupToken(dataDir);
    const res = await request(app)
      .post('/api/setup')
      .send({ token, username: 'owner', password: 'setuppass1' });

    expect(res.status).toBe(201);
    expect(res.body.user.username).toBe('owner');
    expect(res.body.user.role).toBe('admin');
    // 明示 pick を怠ると User 行全体（passwordHash 込み）が漏れる
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(sessionCookie(res)).toBeDefined();
  });

  it('発行された Cookie でそのまま認証済みリクエストが通る', async () => {
    const token = await ensureSetupToken(dataDir);
    const agent = request.agent(app);
    const res = await agent
      .post('/api/setup')
      .send({ token, username: 'owner', password: 'setuppass1' });
    expect(res.status).toBe(201);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe('owner');
  });

  it('成功するとトークンが破棄される', async () => {
    const token = await ensureSetupToken(dataDir);
    await request(app)
      .post('/api/setup')
      .send({ token, username: 'owner', password: 'setuppass1' });

    expect(await readSetupToken(dataDir)).toBeNull();
  });

  it('トークンが違えば 403 で、ユーザーは作られずトークンも残る', async () => {
    await ensureSetupToken(dataDir);
    const res = await request(app)
      .post('/api/setup')
      .send({ token: 'wrong-token', username: 'owner', password: 'setuppass1' });

    expect(res.status).toBe(403);
    expect(await db.user.count()).toBe(0);
    // 失敗でトークンを消すと、打ち間違い1回でセットアップ不能になる
    expect(await readSetupToken(dataDir)).not.toBeNull();
  });

  it('トークンが未発行なら 403', async () => {
    const res = await request(app)
      .post('/api/setup')
      .send({ token: 'anything', username: 'owner', password: 'setuppass1' });

    expect(res.status).toBe(403);
    expect(await db.user.count()).toBe(0);
  });

  it('セットアップ済みなら 409 で、トークンファイルがあっても消えない', async () => {
    await db.user.create({ data: { username: 'existing', passwordHash: 'x', role: 'admin' } });
    const token = await ensureSetupToken(dataDir);
    const res = await request(app)
      .post('/api/setup')
      .send({ token, username: 'owner', password: 'setuppass1' });

    expect(res.status).toBe(409);
    expect(await db.user.count()).toBe(1);
    expect(await readSetupToken(dataDir)).toBe(token);
  });

  it('パスワードが8文字未満なら 400 でユーザーは作られない', async () => {
    const token = await ensureSetupToken(dataDir);
    const res = await request(app)
      .post('/api/setup')
      .send({ token, username: 'owner', password: '1234567' });

    expect(res.status).toBe(400);
    expect(await db.user.count()).toBe(0);
  });

  it('token が空なら 400', async () => {
    await ensureSetupToken(dataDir);
    const res = await request(app)
      .post('/api/setup')
      .send({ token: '  ', username: 'owner', password: 'setuppass1' });

    expect(res.status).toBe(400);
    expect(await db.user.count()).toBe(0);
  });

  it('username が空なら 400', async () => {
    const token = await ensureSetupToken(dataDir);
    const res = await request(app)
      .post('/api/setup')
      .send({ token, username: '  ', password: 'setuppass1' });

    expect(res.status).toBe(400);
    expect(await db.user.count()).toBe(0);
  });

  // 直列化が無いと両方が user.count() === 0 を読み、admin が2人できる
  it('同時に2本 POST しても admin は1人だけ（片方は 409）', async () => {
    const token = await ensureSetupToken(dataDir);
    const [a, b] = await Promise.all([
      request(app).post('/api/setup').send({ token, username: 'owner-a', password: 'setuppass1' }),
      request(app).post('/api/setup').send({ token, username: 'owner-b', password: 'setuppass1' })
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect(await db.user.count()).toBe(1);
  });
});

// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createAuthRouter } from './index';
import { hashPassword, verifyPassword } from '../../helpers/auth';
import { errorHandler } from '../../middleware/errorHandler';

// user / session を無条件 deleteMany するため専用 numbered DB（test40）を使う
// のではなく専用 DB を使う（双方が user を deleteMany するため）
const testDbPath = path.resolve(__dirname, '../../../prisma/test40.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(cookieParser());
app.use(express.json());
// レートリミッタはログインを複数回呼ぶテストで 429 になるため無効化する
app.use(
  '/api/auth',
  createAuthRouter(db, (_req, _res, next) => next())
);
app.use(errorHandler);

const OLD = 'oldpassword1';
const NEW = 'newpassword1';

let userId: string;

const clean = async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
};

beforeEach(async () => {
  await clean();
  const user = await db.user.create({
    data: { username: 'pwuser', passwordHash: await hashPassword(OLD), role: 'user' }
  });
  userId = user.id;
});

afterEach(clean);

const loginAgent = async () => {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ username: 'pwuser', password: OLD });
  expect(res.status).toBe(200);
  return agent;
};

describe('PUT /api/auth/password', () => {
  it('現在のパスワードが正しければ変更でき 204 を返す', async () => {
    const agent = await loginAgent();
    const res = await agent
      .put('/api/auth/password')
      .send({ currentPassword: OLD, newPassword: NEW });
    expect(res.status).toBe(204);

    const saved = await db.user.findUnique({ where: { id: userId } });
    expect(await verifyPassword(NEW, saved!.passwordHash)).toBe(true);
  });

  it('現在のパスワードが誤っていれば 400 で変更されない', async () => {
    const agent = await loginAgent();
    const res = await agent
      .put('/api/auth/password')
      .send({ currentPassword: 'wrongpassword', newPassword: NEW });
    expect(res.status).toBe(400);

    const saved = await db.user.findUnique({ where: { id: userId } });
    expect(await verifyPassword(OLD, saved!.passwordHash)).toBe(true);
  });

  it('新パスワードが8文字未満なら 400', async () => {
    const agent = await loginAgent();
    const res = await agent
      .put('/api/auth/password')
      .send({ currentPassword: OLD, newPassword: 'short' });
    expect(res.status).toBe(400);
  });

  // /api/auth はグローバル requireAuth の外にあるため、ここが抜けると無認証で叩ける
  it('未認証は 401', async () => {
    const res = await request(app)
      .put('/api/auth/password')
      .send({ currentPassword: OLD, newPassword: NEW });
    expect(res.status).toBe(401);
  });

  it('変更後、他端末のセッションは失効し自分のセッションは残る', async () => {
    const agent = await loginAgent();
    // 別端末のログインを模す
    await db.session.create({
      data: { id: 'other-device', userId, expiresAt: new Date(Date.now() + 100000) }
    });
    expect(await db.session.count({ where: { userId } })).toBe(2);

    await agent.put('/api/auth/password').send({ currentPassword: OLD, newPassword: NEW });

    const remaining = await db.session.findMany({ where: { userId } });
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).not.toBe('other-device');

    // 自分のセッションは生きているので続けて操作できる
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });
});

// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createAuthRouter } from './index';
import { hashPassword } from '../../helpers/auth';
import { errorHandler } from '../../middleware/errorHandler';

// user / session を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test46.db');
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

const PASSWORD = 'sessionpass123';
let userId: string;
let otherId: string;

const clean = async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
};

beforeEach(async () => {
  await clean();
  const hash = await hashPassword(PASSWORD);
  userId = (await db.user.create({ data: { username: 'sessuser', passwordHash: hash } })).id;
  otherId = (await db.user.create({ data: { username: 'sessother', passwordHash: hash } })).id;
});

afterEach(clean);

const login = async (username = 'sessuser') => {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ username, password: PASSWORD });
  expect(res.status).toBe(200);
  return agent;
};

describe('GET /api/auth/sessions', () => {
  it('自分のセッション一覧を返す', async () => {
    const agent = await login();
    const res = await agent.get('/api/auth/sessions');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].current).toBe(true);
    expect(res.body[0].lastAccessedAt).toBeTruthy();
  });

  // 完全な id は Cookie 相当の資格情報。返すと画面に出た瞬間に乗っ取れる
  it('セッション ID は先頭 8 文字までしか返さない', async () => {
    const agent = await login();
    const res = await agent.get('/api/auth/sessions');

    const stored = await db.session.findFirst({ where: { userId } });
    expect(res.body[0].id).toHaveLength(8);
    expect(res.body[0].id).not.toBe(stored!.id);
    expect(stored!.id.startsWith(res.body[0].id)).toBe(true);
  });

  it('他ユーザーのセッションは含まれない', async () => {
    await db.session.create({
      data: { id: 'other-device-session', userId: otherId, expiresAt: new Date(Date.now() + 1e6) }
    });
    const agent = await login();
    const res = await agent.get('/api/auth/sessions');

    expect(res.body).toHaveLength(1);
    expect(res.body[0].current).toBe(true);
  });

  it('複数端末のセッションを最終アクセス順で返す', async () => {
    const agent = await login();
    await db.session.create({
      data: {
        id: 'older-device-xxxxx',
        userId,
        expiresAt: new Date(Date.now() + 1e6),
        lastAccessedAt: new Date(Date.now() - 1e6),
        userAgent: 'OldBrowser'
      }
    });
    const res = await agent.get('/api/auth/sessions');

    expect(res.body).toHaveLength(2);
    expect(res.body[0].current).toBe(true);
    expect(res.body[1].userAgent).toBe('OldBrowser');
  });

  it('未認証は 401', async () => {
    expect((await request(app).get('/api/auth/sessions')).status).toBe(401);
  });
});

describe('DELETE /api/auth/sessions/:idPrefix', () => {
  it('他端末のセッションを失効できる', async () => {
    const agent = await login();
    await db.session.create({
      data: { id: 'other-device-yyyyy', userId, expiresAt: new Date(Date.now() + 1e6) }
    });

    const res = await agent.delete('/api/auth/sessions/other-de');
    expect(res.status).toBe(200);
    expect(await db.session.count({ where: { id: 'other-device-yyyyy' } })).toBe(0);
    // 自分のセッションは残る
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  // 自分のセッションを消すと操作中に突然ログアウトする。ログアウト導線へ誘導する
  it('現在のセッションは 400 で拒否する', async () => {
    const agent = await login();
    const list = await agent.get('/api/auth/sessions');
    const res = await agent.delete(`/api/auth/sessions/${list.body[0].id}`);

    expect(res.status).toBe(400);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  // 他人のセッションを prefix 総当たりで消せないこと
  it('他ユーザーのセッションは 404（削除されない）', async () => {
    await db.session.create({
      data: { id: 'victim-session-zzz', userId: otherId, expiresAt: new Date(Date.now() + 1e6) }
    });
    const agent = await login();

    const res = await agent.delete('/api/auth/sessions/victim-s');
    expect(res.status).toBe(404);
    expect(await db.session.count({ where: { id: 'victim-session-zzz' } })).toBe(1);
  });

  it('存在しない prefix は 404', async () => {
    const agent = await login();
    expect((await agent.delete('/api/auth/sessions/nosuchid')).status).toBe(404);
  });

  it('未認証は 401', async () => {
    expect((await request(app).delete('/api/auth/sessions/abcdefgh')).status).toBe(401);
  });
});

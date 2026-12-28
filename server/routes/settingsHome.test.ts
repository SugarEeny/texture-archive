// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsHomeRouter } from './settings/home';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';
import { writeUserSetting } from '../helpers/userSettings/store';

// user / userSetting を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test67.db');
const db = createDb(`file:${testDbPath}`);

const OTHER = 'home-other-user';

let app: express.Application;

/** 指定ユーザーとして叩くアプリを組む（他人の設定に触れないことの検証に使う） */
function buildApp(userId: string): express.Application {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ id: userId }));
  a.use('/api', createSettingsHomeRouter(db));
  a.use(errorHandler);
  return a;
}

const clean = async () => {
  await db.userSetting.deleteMany();
  await db.user.deleteMany();
};

beforeEach(async () => {
  await clean();
  await ensureTestUser(db);
  await ensureTestUser(db, OTHER);
  app = buildApp(TEST_USER_ID);
});

afterEach(clean);

describe('GET /api/settings/home', () => {
  it('未設定なら既定（すべての作品）を返す', async () => {
    const res = await request(app).get('/api/settings/home');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ kind: 'contents' });
  });

  it('保存済みの値を返す', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'home', { kind: 'contents' });
    const res = await request(app).get('/api/settings/home');
    expect(res.body).toEqual({ kind: 'contents' });
  });

  // 存在チェックはしない（消えた盤へのフォールバックはフロントの解決時に行う）
  it('存在しないダッシュボード ID でも 200 でそのまま返す', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'home', { kind: 'dashboard', dashboardId: 'gone' });
    const res = await request(app).get('/api/settings/home');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ kind: 'dashboard', dashboardId: 'gone' });
  });
});

describe('PUT /api/settings/home', () => {
  it('ダッシュボード指定: 200 + 保存した値を返し 永続化される', async () => {
    const body = { kind: 'dashboard', dashboardId: 'clx0000000000000000000000' };
    const res = await request(app).put('/api/settings/home').send(body);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(body);

    expect((await request(app).get('/api/settings/home')).body).toEqual(body);
  });

  it('すべての作品・先頭のダッシュボードへも切り替えられる', async () => {
    await request(app).put('/api/settings/home').send({ kind: 'contents' });
    expect((await request(app).get('/api/settings/home')).body).toEqual({ kind: 'contents' });

    await request(app).put('/api/settings/home').send({ kind: 'first-dashboard' });
    expect((await request(app).get('/api/settings/home')).body).toEqual({
      kind: 'first-dashboard'
    });
  });

  it.each([
    ['未知の kind', { kind: 'stats' }],
    ['kind 無し', {}],
    ['dashboardId 無し', { kind: 'dashboard' }],
    ['dashboardId が空文字', { kind: 'dashboard', dashboardId: '' }],
    ['余計なキー', { kind: 'contents', dashboardId: 'x' }],
    ['配列', []]
  ])('%s は 400', async (_label, body) => {
    const res = await request(app).put('/api/settings/home').send(body);
    expect(res.status).toBe(400);
  });

  it('不正値を送っても保存済みの値は壊れない', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'home', { kind: 'contents' });
    await request(app).put('/api/settings/home').send({ kind: 'stats' });
    expect((await request(app).get('/api/settings/home')).body).toEqual({ kind: 'contents' });
  });
});

// 方式Aの核心。設定はアカウントに紐づくので、他人の分は見えても書けてもいけない
describe('他ユーザーの設定には触れない', () => {
  it('他ユーザーの保存値は GET に出てこない（自分の既定が返る）', async () => {
    await writeUserSetting(db, OTHER, 'home', { kind: 'dashboard', dashboardId: 'other' });
    const res = await request(app).get('/api/settings/home');
    expect(res.body).toEqual({ kind: 'contents' });
  });

  it('PUT は他ユーザーの行を書き換えない', async () => {
    await writeUserSetting(db, OTHER, 'home', { kind: 'dashboard', dashboardId: 'theirs' });
    await request(app).put('/api/settings/home').send({ kind: 'contents' });

    const theirs = await db.userSetting.findUnique({
      where: { userId_key: { userId: OTHER, key: 'home' } }
    });
    expect(JSON.parse(theirs!.value)).toEqual({ kind: 'dashboard', dashboardId: 'theirs' });
  });

  it('同じ DB を別ユーザーとして見ると、それぞれの設定が返る', async () => {
    await request(app).put('/api/settings/home').send({ kind: 'contents' });
    await request(buildApp(OTHER))
      .put('/api/settings/home')
      .send({ kind: 'dashboard', dashboardId: 'theirs' });

    expect((await request(app).get('/api/settings/home')).body).toEqual({ kind: 'contents' });
    expect((await request(buildApp(OTHER)).get('/api/settings/home')).body).toEqual({
      kind: 'dashboard',
      dashboardId: 'theirs'
    });
  });
});

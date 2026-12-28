// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsNewBadgeRouter } from './settings/newBadge';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';
import { writeUserSetting } from '../helpers/userSettings/store';

// user / userSetting を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test265.db');
const db = createDb(`file:${testDbPath}`);

const OTHER = 'new-badge-other-user';
const URL = '/api/settings/new-badge';
const DEFAULT = { enabled: true, days: 7, basis: 'created', hideOpened: true };

let app: express.Application;

/** 指定ユーザーとして叩くアプリを組む（他人の設定に触れないことの検証に使う） */
function buildApp(userId: string): express.Application {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ id: userId }));
  a.use('/api', createSettingsNewBadgeRouter(db));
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

describe('GET /api/settings/new-badge', () => {
  it('未設定なら既定値を返す', async () => {
    const res = await request(app).get(URL);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(DEFAULT);
  });

  it('保存済みの値を返す', async () => {
    const value = { enabled: false, days: 30, basis: 'release', hideOpened: false };
    await writeUserSetting(db, TEST_USER_ID, 'newBadge', value);
    expect((await request(app).get(URL)).body).toEqual(value);
  });
});

describe('PUT /api/settings/new-badge', () => {
  it('200 + 保存した値を返し、GET で往復できる', async () => {
    const body = { enabled: false, days: 365, basis: 'release', hideOpened: false };
    const res = await request(app).put(URL).send(body);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(body);
    expect((await request(app).get(URL)).body).toEqual(body);
  });

  it('省略したキーは既定で補って丸ごと差し替える', async () => {
    await request(app).put(URL).send({ days: 30, enabled: false });
    const res = await request(app).put(URL).send({ days: 14 });
    expect(res.body).toEqual({ ...DEFAULT, days: 14 });
    expect((await request(app).get(URL)).body).toEqual({ ...DEFAULT, days: 14 });
  });

  it.each([
    ['days が 0', { days: 0 }],
    ['days が 366', { days: 366 }],
    ['days が小数', { days: 7.5 }],
    ['days が文字列', { days: '7' }],
    ['basis の不正値', { basis: 'updated' }],
    ['enabled が真偽値でない', { enabled: 'yes' }],
    ['余計なキー', { extra: 1 }],
    ['配列', []]
  ])('%s は 400', async (_label, body) => {
    const res = await request(app).put(URL).send(body);
    expect(res.status).toBe(400);
  });

  it('不正値を送っても保存済みの値は壊れない', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'newBadge', { days: 30 });
    await request(app).put(URL).send({ days: 0 });
    expect((await request(app).get(URL)).body.days).toBe(30);
  });
});

describe('他ユーザーの設定には触れない', () => {
  it('他ユーザーの保存値は GET に出てこない（自分の既定が返る）', async () => {
    await writeUserSetting(db, OTHER, 'newBadge', { days: 90 });
    expect((await request(app).get(URL)).body).toEqual(DEFAULT);
  });

  it('PUT は他ユーザーの行を書き換えない', async () => {
    await writeUserSetting(db, OTHER, 'newBadge', { days: 90 });
    await request(app).put(URL).send({ days: 3 });
    const theirs = await db.userSetting.findUnique({
      where: { userId_key: { userId: OTHER, key: 'newBadge' } }
    });
    expect(JSON.parse(theirs!.value).days).toBe(90);
  });

  it('別ユーザーとして見ると、それぞれの設定が返る', async () => {
    await request(app).put(URL).send({ days: 3 });
    await request(buildApp(OTHER)).put(URL).send({ days: 90 });
    expect((await request(app).get(URL)).body.days).toBe(3);
    expect((await request(buildApp(OTHER)).get(URL)).body.days).toBe(90);
  });
});

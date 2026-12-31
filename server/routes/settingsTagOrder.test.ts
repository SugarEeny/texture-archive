// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsTagOrderRouter } from './settings/tagOrder';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';
import { writeUserSetting } from '../helpers/userSettings/store';

// user / userSetting を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test305.db');
const db = createDb(`file:${testDbPath}`);

const OTHER = 'tag-order-other-user';
const URL = '/api/settings/tag-order';

/** 指定ユーザーとして叩くアプリを組む（他人の設定に触れないことの検証に使う） */
function buildApp(userId: string): express.Application {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ id: userId }));
  a.use('/api', createSettingsTagOrderRouter(db));
  a.use(errorHandler);
  return a;
}

const mine = buildApp(TEST_USER_ID);
const theirs = buildApp(OTHER);

const clean = async () => {
  await db.userSetting.deleteMany();
  await db.user.deleteMany();
};

beforeEach(async () => {
  await clean();
  await ensureTestUser(db);
  await ensureTestUser(db, OTHER);
});

afterEach(clean);

describe('タグの並び順の個人設定 API', () => {
  it('未設定なら使用件数の多い順を返す', async () => {
    const res = await request(mine).get(URL);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ order: 'usage' });
  });

  it.each(['usage', 'name', 'newest'])('%s を保存して読み返せる', async (order) => {
    const res = await request(mine).put(URL).send({ order });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ order });
    expect((await request(mine).get(URL)).body).toEqual({ order });
  });

  it.each([
    ['知らない並び順', { order: 'recent' }],
    ['文字列でない並び順', { order: 1 }],
    ['余計なキー', { order: 'name', extra: 1 }],
    ['配列', []]
  ])('%s は 400 で、保存済みの値は変わらない', async (_label, body) => {
    await writeUserSetting(db, TEST_USER_ID, 'tagOrder', { order: 'name' });
    expect((await request(mine).put(URL).send(body)).status).toBe(400);
    expect((await request(mine).get(URL)).body).toEqual({ order: 'name' });
  });

  it('保存済みの値が壊れていたら既定を返す', async () => {
    await db.userSetting.create({
      data: { userId: TEST_USER_ID, key: 'tagOrder', value: JSON.stringify({ order: 'recent' }) }
    });
    expect((await request(mine).get(URL)).body).toEqual({ order: 'usage' });
  });

  it('ユーザーごとに独立している', async () => {
    await request(mine).put(URL).send({ order: 'name' });
    await request(theirs).put(URL).send({ order: 'newest' });
    expect((await request(mine).get(URL)).body).toEqual({ order: 'name' });
    expect((await request(theirs).get(URL)).body).toEqual({ order: 'newest' });
  });
});

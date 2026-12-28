// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsSharedVisibilityRouter } from './settings/sharedVisibility';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';
import { writeUserSetting } from '../helpers/userSettings/store';
import { createWriteGuard } from '../helpers/writeGuard';

// user / userSetting を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test274.db');
const db = createDb(`file:${testDbPath}`);

const OTHER = 'shared-visibility-other-user';
const URL = '/api/settings/shared-visibility';
const DEFAULT = { bookmarkLists: true, contentLists: true, playlists: true, dashboards: true };

function buildApp(userId: string, role = 'admin', guard = false): express.Application {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ id: userId, role }));
  if (guard) a.use('/api', createWriteGuard());
  a.use('/api', createSettingsSharedVisibilityRouter(db));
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
});

afterEach(clean);

describe('/api/settings/shared-visibility', () => {
  it('未保存なら既定値（表示する）を返す', async () => {
    const res = await request(buildApp(TEST_USER_ID)).get(URL);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(DEFAULT);
  });

  it('PUT で保存して GET に反映される', async () => {
    const app = buildApp(TEST_USER_ID);
    const res = await request(app)
      .put(URL)
      .send({ bookmarkLists: false, contentLists: true, playlists: true, dashboards: true });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
    expect((await request(app).get(URL)).body).toEqual({
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
  });

  it('省略したキーは既定で補う', async () => {
    const res = await request(buildApp(TEST_USER_ID)).put(URL).send({});
    expect(res.body).toEqual(DEFAULT);
  });

  it.each([
    ['文字列', { bookmarkLists: 'no', contentLists: true, playlists: true, dashboards: true }],
    ['余計なキー', { extra: 1 }],
    ['配列', []]
  ])('%s は 400 で、保存済みの値は壊れない', async (_l, body) => {
    const app = buildApp(TEST_USER_ID);
    await writeUserSetting(db, TEST_USER_ID, 'sharedVisibility', {
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
    expect((await request(app).put(URL).send(body)).status).toBe(400);
    expect((await request(app).get(URL)).body).toEqual({
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
  });

  it('他ユーザーの設定は見えず、書き換えもしない', async () => {
    await writeUserSetting(db, OTHER, 'sharedVisibility', {
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
    const app = buildApp(TEST_USER_ID);
    expect((await request(app).get(URL)).body).toEqual(DEFAULT);
    await request(app)
      .put(URL)
      .send({ bookmarkLists: true, contentLists: true, playlists: true, dashboards: true });
    expect((await request(buildApp(OTHER)).get(URL)).body).toEqual({
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
  });

  it('role=user でも writeGuard を通って書ける', async () => {
    const app = buildApp(TEST_USER_ID, 'user', true);
    const res = await request(app)
      .put(URL)
      .send({ bookmarkLists: false, contentLists: true, playlists: true, dashboards: true });
    expect(res.status).toBe(200);
    expect((await request(app).get(URL)).body).toEqual({
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
  });
});

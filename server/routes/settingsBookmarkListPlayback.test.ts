// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsBookmarkListPlaybackRouter } from './settings/bookmarkListPlayback';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';
import { writeUserSetting } from '../helpers/userSettings/store';

// user / userSetting を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test273.db');
const db = createDb(`file:${testDbPath}`);

const OTHER = 'bookmark-list-playback-other-user';
const URL = '/api/settings/bookmark-list-playback';
const DEFAULT = {
  point: 'manual',
  pointSeconds: 10,
  page: 'manual',
  pageSeconds: 10,
  keepPlaying: false,
  keepProgress: true
};

let app: express.Application;

/** 指定ユーザーとして叩くアプリを組む（他人の設定に触れないことの検証に使う） */
function buildApp(userId: string): express.Application {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ id: userId }));
  a.use('/api', createSettingsBookmarkListPlaybackRouter(db));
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

describe('GET /api/settings/bookmark-list-playback', () => {
  it('未設定なら既定値を返す', async () => {
    const res = await request(app).get(URL);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(DEFAULT);
  });

  it('保存済みの値を返す', async () => {
    const value = {
      point: 'file-end',
      pointSeconds: 30,
      page: 'seconds',
      pageSeconds: 5,
      keepPlaying: true,
      keepProgress: false
    };
    await writeUserSetting(db, TEST_USER_ID, 'bookmarkListPlayback', value);
    expect((await request(app).get(URL)).body).toEqual(value);
  });
});

describe('PUT /api/settings/bookmark-list-playback', () => {
  it('200 + 保存した値を返し、GET で往復できる', async () => {
    const body = {
      point: 'seconds',
      pointSeconds: 3600,
      page: 'seconds',
      pageSeconds: 1,
      keepPlaying: true,
      keepProgress: false
    };
    const res = await request(app).put(URL).send(body);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(body);
    expect((await request(app).get(URL)).body).toEqual(body);
  });

  it('省略したキーは既定で補って丸ごと差し替える', async () => {
    await request(app).put(URL).send({ pointSeconds: 30, point: 'seconds' });
    const res = await request(app).put(URL).send({ pointSeconds: 14 });
    expect(res.body).toEqual({ ...DEFAULT, pointSeconds: 14 });
    expect((await request(app).get(URL)).body).toEqual({ ...DEFAULT, pointSeconds: 14 });
  });

  it('keepPlaying の無い古い保存値（4 キー）も読め、false で補われる', async () => {
    await db.userSetting.create({
      data: {
        userId: TEST_USER_ID,
        key: 'bookmarkListPlayback',
        value: JSON.stringify({
          point: 'file-end',
          pointSeconds: 30,
          page: 'seconds',
          pageSeconds: 5
        })
      }
    });
    expect((await request(app).get(URL)).body).toEqual({
      point: 'file-end',
      pointSeconds: 30,
      page: 'seconds',
      pageSeconds: 5,
      keepPlaying: false,
      keepProgress: true
    });
  });

  it.each([
    ['keepProgress が文字列', { keepProgress: 'no' }],
    ['keepPlaying が文字列', { keepPlaying: 'yes' }],
    ['pointSeconds が 0', { pointSeconds: 0 }],
    ['pointSeconds が 3601', { pointSeconds: 3601 }],
    ['pageSeconds が小数', { pageSeconds: 7.5 }],
    ['pageSeconds が文字列', { pageSeconds: '7' }],
    ['point の不正値', { point: 'auto' }],
    ['page に file-end（画像には無い）', { page: 'file-end' }],
    ['余計なキー', { extra: 1 }],
    ['配列', []]
  ])('%s は 400', async (_label, body) => {
    const res = await request(app).put(URL).send(body);
    expect(res.status).toBe(400);
  });

  it('不正値を送っても保存済みの値は壊れない', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'bookmarkListPlayback', { pointSeconds: 30 });
    await request(app).put(URL).send({ pointSeconds: 0 });
    expect((await request(app).get(URL)).body.pointSeconds).toBe(30);
  });
});

describe('他ユーザーの設定には触れない', () => {
  it('他ユーザーの保存値は GET に出てこない（自分の既定が返る）', async () => {
    await writeUserSetting(db, OTHER, 'bookmarkListPlayback', { pointSeconds: 90 });
    expect((await request(app).get(URL)).body).toEqual(DEFAULT);
  });

  it('PUT は他ユーザーの行を書き換えない', async () => {
    await writeUserSetting(db, OTHER, 'bookmarkListPlayback', { pointSeconds: 90 });
    await request(app).put(URL).send({ pointSeconds: 3 });
    const theirs = await db.userSetting.findUnique({
      where: { userId_key: { userId: OTHER, key: 'bookmarkListPlayback' } }
    });
    expect(JSON.parse(theirs!.value).pointSeconds).toBe(90);
  });

  it('別ユーザーとして見ると、それぞれの設定が返る', async () => {
    await request(app).put(URL).send({ pointSeconds: 3 });
    await request(buildApp(OTHER)).put(URL).send({ pointSeconds: 90 });
    expect((await request(app).get(URL)).body.pointSeconds).toBe(3);
    expect((await request(buildApp(OTHER)).get(URL)).body.pointSeconds).toBe(90);
  });
});

// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createFavoritesRouter } from './favorites';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';

// creator / publisher / series と user を deleteMany するため専用 numbered DB を使う
// （.claude/rules/testing.md）
const testDbPath = path.resolve(__dirname, '../../prisma/test48.db');
const db = createDb(`file:${testDbPath}`);

const OTHER_USER_ID = 'favorites-other-user';
const TEST_PREFIX = '__favorites_test__';

let app!: express.Express;
let otherApp!: express.Express;

function buildApp(userId: string): express.Express {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ id: userId }));
  a.use('/api', createFavoritesRouter(db));
  return a;
}

beforeAll(async () => {
  app = buildApp(TEST_USER_ID);
  otherApp = buildApp(OTHER_USER_ID);
});

async function cleanup() {
  await db.creator.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
  await db.publisher.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
  await db.series.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
}

beforeEach(async () => {
  await cleanup();
  await ensureTestUser(db, TEST_USER_ID);
  await ensureTestUser(db, OTHER_USER_ID);
});
afterEach(cleanup);

/** kind ごとの差分（URL セグメント / レスポンスキー / 対象の作成）をここに集約する */
const KINDS = [
  {
    segment: 'creators',
    key: 'creator',
    create: (suffix: string) => db.creator.create({ data: { name: `${TEST_PREFIX}${suffix}` } })
  },
  {
    segment: 'publishers',
    key: 'publisher',
    create: (suffix: string) => db.publisher.create({ data: { name: `${TEST_PREFIX}${suffix}` } })
  },
  {
    segment: 'series',
    key: 'series',
    create: (suffix: string) => db.series.create({ data: { title: `${TEST_PREFIX}${suffix}` } })
  }
] as const;

describe('GET /api/favorites', () => {
  it('お気に入りが無ければ3種とも空配列を返す', async () => {
    const res = await request(app).get('/api/favorites');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ creator: [], publisher: [], series: [] });
  });
});

describe.each(KINDS)('お気に入り $segment', ({ segment, key, create }) => {
  it('PUT で登録すると GET に id と favoritedAt が出る', async () => {
    const target = await create('a');

    const put = await request(app).put(`/api/favorites/${segment}/${target.id}`);
    expect(put.status).toBe(200);
    expect(put.body.isFavorite).toBe(true);
    expect(typeof put.body.favoritedAt).toBe('string');

    const res = await request(app).get('/api/favorites');
    expect(res.body[key]).toEqual([{ id: target.id, favoritedAt: put.body.favoritedAt }]);
  });

  it('PUT を2回呼んでも1件のままで favoritedAt が変わらない（冪等）', async () => {
    const target = await create('b');

    const first = await request(app).put(`/api/favorites/${segment}/${target.id}`);
    const second = await request(app).put(`/api/favorites/${segment}/${target.id}`);
    expect(second.status).toBe(200);
    expect(second.body.favoritedAt).toBe(first.body.favoritedAt);

    const res = await request(app).get('/api/favorites');
    expect(res.body[key]).toHaveLength(1);
  });

  it('DELETE で解除される', async () => {
    const target = await create('c');
    await request(app).put(`/api/favorites/${segment}/${target.id}`);

    const del = await request(app).delete(`/api/favorites/${segment}/${target.id}`);
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ isFavorite: false });

    const res = await request(app).get('/api/favorites');
    expect(res.body[key]).toEqual([]);
  });

  it('未登録に DELETE しても 200（冪等）', async () => {
    const target = await create('d');
    const del = await request(app).delete(`/api/favorites/${segment}/${target.id}`);
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ isFavorite: false });
  });

  it('存在しない id への PUT は 404', async () => {
    const res = await request(app).put(`/api/favorites/${segment}/999999`);
    expect(res.status).toBe(404);
  });

  it('数値でない id は 400', async () => {
    const res = await request(app).put(`/api/favorites/${segment}/abc`);
    expect(res.status).toBe(400);
  });

  it('別ユーザーのお気に入りは混ざらない', async () => {
    const mine = await create('mine');
    const theirs = await create('theirs');
    await request(app).put(`/api/favorites/${segment}/${mine.id}`);
    await request(otherApp).put(`/api/favorites/${segment}/${theirs.id}`);

    const res = await request(app).get('/api/favorites');
    expect(res.body[key].map((f: { id: number }) => f.id)).toEqual([mine.id]);

    const otherRes = await request(otherApp).get('/api/favorites');
    expect(otherRes.body[key].map((f: { id: number }) => f.id)).toEqual([theirs.id]);
  });
});

describe('参照先の削除', () => {
  // 専用テーブル + FK cascade を採用した根拠の回帰。孤児行が残らないことを固定する
  it('クリエイターを削除するとお気に入り行も消える', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}cascade` } });
    await request(app).put(`/api/favorites/creators/${creator.id}`);
    const before = await request(app).get('/api/favorites');
    expect(before.body.creator).toHaveLength(1);

    await db.creator.delete({ where: { id: creator.id } });

    const res = await request(app).get('/api/favorites');
    expect(res.body.creator).toEqual([]);
  });
});

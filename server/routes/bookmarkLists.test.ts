// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import express from 'express';
import type { Express } from 'express';
import request from 'supertest';
import { createTestDb } from '../test/createTestApp';
import { stubAuth, ensureTestUser } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { createBookmarkListsRouter } from './bookmarkLists';

/** ブックマークリスト API（リスト本体）。**test269.db**（bookmarkListAccess.test.ts と共有するので、掃除は自分のユーザーの行だけに限る） */
const db = createTestDb('test269.db');

const OWNER = 'bml-owner';
const OTHER = 'bml-other';
const ADMIN = 'bml-admin';

function buildApp(userId: string, role = 'user'): Express {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ id: userId, role }));
  app.use('/api', createBookmarkListsRouter(db));
  app.use(errorHandler);
  return app;
}

let ownerApp: Express;
let otherApp: Express;
let adminApp: Express;

async function seed(userId: string, name: string, sortOrder = 0) {
  return db.bookmarkList.create({ data: { userId, name, sortOrder } });
}

beforeAll(async () => {
  await ensureTestUser(db, OWNER, 'user');
  await ensureTestUser(db, OTHER, 'user');
  await ensureTestUser(db, ADMIN, 'admin');
  ownerApp = buildApp(OWNER);
  otherApp = buildApp(OTHER);
  adminApp = buildApp(ADMIN, 'admin');
});
const cleanup = () =>
  db.bookmarkList.deleteMany({ where: { userId: { in: [OWNER, OTHER, ADMIN] } } });
beforeEach(cleanup);
afterEach(cleanup);

describe('GET /api/bookmark-lists', () => {
  it('1件も無ければ空配列', async () => {
    const res = await request(ownerApp).get('/api/bookmark-lists');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('自分の全件（sortOrder → id）→ 他人の共有分の順で返し、他人の非共有は載せない', async () => {
    const b = await seed(OWNER, 'B', 1);
    const a = await seed(OWNER, 'A', 0);
    const c = await seed(OWNER, 'C', 1);
    const shared = await db.bookmarkList.create({
      data: { userId: OTHER, name: '他人の共有', isShared: true }
    });
    await db.bookmarkList.create({ data: { userId: OTHER, name: '他人の非共有' } });

    const res = await request(ownerApp).get('/api/bookmark-lists');
    expect(res.body.map((r: { id: number }) => r.id)).toEqual([a.id, b.id, c.id, shared.id]);
    expect(res.body[3]).toMatchObject({
      isOwner: false,
      ownerName: `fixture-${OTHER}`,
      isShared: true
    });
    expect(res.body[0]).toMatchObject({
      name: 'A',
      icon: 'bookmark',
      isShared: false,
      sortOrder: 0,
      itemCount: 0,
      isOwner: true,
      ownerName: `fixture-${OWNER}`
    });
  });
});

describe('POST /api/bookmark-lists', () => {
  it('名前を trim して末尾の sortOrder で作る', async () => {
    const first = await request(ownerApp).post('/api/bookmark-lists').send({ name: ' 一つ目 ' });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      name: '一つ目',
      icon: 'bookmark',
      sortOrder: 0,
      isOwner: true,
      ownerName: `fixture-${OWNER}`
    });

    const second = await request(ownerApp)
      .post('/api/bookmark-lists')
      .send({ name: '二つ目', icon: 'star' });
    expect(second.body).toMatchObject({ icon: 'star', sortOrder: 1 });
  });

  it('作成と同時に共有できる（既定は共有しない）', async () => {
    const shared = await request(ownerApp)
      .post('/api/bookmark-lists')
      .send({ name: '共有', isShared: true });
    expect(shared.status).toBe(201);
    expect(shared.body.isShared).toBe(true);
    const plain = await request(ownerApp).post('/api/bookmark-lists').send({ name: '非共有' });
    expect(plain.body.isShared).toBe(false);
  });

  it.each([
    ['空', { name: '' }],
    ['空白のみ', { name: '   ' }],
    ['51文字', { name: 'あ'.repeat(51) }],
    ['未知のキー', { name: 'a', color: 'red' }],
    ['isShared が真偽値でない', { name: 'a', isShared: 'yes' }]
  ])('%s は 400', async (_l, body) => {
    const res = await request(ownerApp).post('/api/bookmark-lists').send(body);
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/bookmark-lists/order', () => {
  it('並べ替え、他人の id は無視する', async () => {
    const a = await seed(OWNER, 'A', 0);
    const b = await seed(OWNER, 'B', 1);
    const foreign = await seed(OTHER, '他人', 5);

    const res = await request(ownerApp)
      .put('/api/bookmark-lists/order')
      .send({ ids: [b.id, foreign.id, a.id] });
    expect(res.status).toBe(200);

    const list = await request(ownerApp).get('/api/bookmark-lists');
    expect(list.body.map((r: { id: number }) => r.id)).toEqual([b.id, a.id]);
    const untouched = await db.bookmarkList.findUnique({ where: { id: foreign.id } });
    expect(untouched?.sortOrder).toBe(5);
  });

  it('ids が配列でなければ 400（:id に解釈されない）', async () => {
    const res = await request(ownerApp).put('/api/bookmark-lists/order').send({ ids: 'x' });
    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/bookmark-lists/:id', () => {
  it('名前とアイコンを変えられる', async () => {
    const row = await seed(OWNER, '旧');
    const res = await request(ownerApp)
      .patch(`/api/bookmark-lists/${row.id}`)
      .send({ name: ' 新 ', icon: 'star' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: '新',
      icon: 'star',
      isOwner: true,
      ownerName: `fixture-${OWNER}`
    });
  });

  it('共有の有無を変えられる', async () => {
    const row = await seed(OWNER, 'a');
    const res = await request(ownerApp)
      .patch(`/api/bookmark-lists/${row.id}`)
      .send({ isShared: true });
    expect(res.status).toBe(200);
    expect(res.body.isShared).toBe(true);
    expect((await db.bookmarkList.findUnique({ where: { id: row.id } }))?.isShared).toBe(true);
  });

  it('他人・admin のリストは 404 で変わらない', async () => {
    const row = await seed(OWNER, '元');
    expect(
      (await request(otherApp).patch(`/api/bookmark-lists/${row.id}`).send({ name: 'x' })).status
    ).toBe(404);
    expect(
      (await request(adminApp).patch(`/api/bookmark-lists/${row.id}`).send({ name: 'x' })).status
    ).toBe(404);
    expect((await db.bookmarkList.findUnique({ where: { id: row.id } }))?.name).toBe('元');
  });

  it('他人の共有リストは 403 で変わらない（非共有は 404）', async () => {
    const row = await db.bookmarkList.create({
      data: { userId: OWNER, name: '元', isShared: true }
    });
    for (const app of [otherApp, adminApp]) {
      expect(
        (await request(app).patch(`/api/bookmark-lists/${row.id}`).send({ name: 'x' })).status
      ).toBe(403);
    }
    expect((await db.bookmarkList.findUnique({ where: { id: row.id } }))?.name).toBe('元');
  });

  it('id が数値でなければ 400', async () => {
    const res = await request(ownerApp).patch('/api/bookmark-lists/abc').send({ name: 'x' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/bookmark-lists/:id', () => {
  it('削除できる', async () => {
    const row = await seed(OWNER, 'a');
    const res = await request(ownerApp).delete(`/api/bookmark-lists/${row.id}`);
    expect(res.status).toBe(200);
    expect(await db.bookmarkList.findUnique({ where: { id: row.id } })).toBeNull();
  });

  it('他人・admin は 404 で消えない', async () => {
    const row = await seed(OWNER, 'a');
    expect((await request(otherApp).delete(`/api/bookmark-lists/${row.id}`)).status).toBe(404);
    expect((await request(adminApp).delete(`/api/bookmark-lists/${row.id}`)).status).toBe(404);
    expect(await db.bookmarkList.findUnique({ where: { id: row.id } })).not.toBeNull();
  });

  it('他人の共有リストは 403 で消えない', async () => {
    const row = await db.bookmarkList.create({
      data: { userId: OWNER, name: 'a', isShared: true }
    });
    for (const app of [otherApp, adminApp]) {
      expect((await request(app).delete(`/api/bookmark-lists/${row.id}`)).status).toBe(403);
    }
    expect(await db.bookmarkList.findUnique({ where: { id: row.id } })).not.toBeNull();
  });
});

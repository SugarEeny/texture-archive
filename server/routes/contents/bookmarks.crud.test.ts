// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import * as path from 'path';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsBookmarksRouter } from './bookmarks';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test5.db');
const db = createDb(`file:${testDbPath}`);

let app: express.Application;

async function setupContent(opts: { deletedAt?: Date } = {}): Promise<number> {
  const content = await db.content.create({
    data: {
      title: 'テストコンテンツ',
      contentTypeId: 'manga',
      // ページで数える作品は page が 1〜総ページ数に限られるので、10 ページの cbz を持たせる
      path: 'test/manga',
      contentFiles: { create: { fileIndex: 0, fileName: 'content.cbz', length: 10 } },
      ...(opts.deletedAt ? { deletedAt: opts.deletedAt } : {})
    }
  });
  return content.id;
}

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();

  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'manga' },
    update: {}
  });

  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsBookmarksRouter(db));
  app.use(errorHandler);
});

afterEach(async () => {
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
});

describe('POST /api/contents/:id/bookmarks', () => {
  it('作成成功: 201 + レスポンスに positionStart・comment が含まれる', async () => {
    const id = await setupContent();
    const res = await request(app)
      .post(`/api/contents/${id}/bookmarks`)
      .send({ page: 7, comment: 'メモ' });

    expect(res.status).toBe(201);
    expect(res.body.positionStart).toBe(7);
    expect(res.body.comment).toBe('メモ');
    expect(res.body.id).toBeDefined();

    const count = await db.contentBookmark.count({ where: { contentId: id } });
    expect(count).toBe(1);
  });

  it('comment 省略 → null で保存', async () => {
    const id = await setupContent();
    const res = await request(app).post(`/api/contents/${id}/bookmarks`).send({ page: 3 });

    expect(res.status).toBe(201);
    expect(res.body.comment).toBeNull();
  });

  it('comment null 明示 → null で保存', async () => {
    const id = await setupContent();
    const res = await request(app)
      .post(`/api/contents/${id}/bookmarks`)
      .send({ page: 3, comment: null });

    expect(res.status).toBe(201);
    expect(res.body.comment).toBeNull();
  });

  it('存在しない id → 404', async () => {
    const res = await request(app).post('/api/contents/99999/bookmarks').send({ page: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Content not found');
  });

  it('deletedAt セット → 404', async () => {
    const id = await setupContent({ deletedAt: new Date() });
    const res = await request(app).post(`/api/contents/${id}/bookmarks`).send({ page: 1 });
    expect(res.status).toBe(404);
  });

  it('NaN id → 400 "Invalid id"', async () => {
    const res = await request(app).post('/api/contents/abc/bookmarks').send({ page: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid id');
  });

  it('page 不正 → 400 "Invalid page"', async () => {
    const id = await setupContent();
    const res = await request(app).post(`/api/contents/${id}/bookmarks`).send({ page: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid page');
  });
});

describe('PATCH /api/contents/:id/bookmarks/:bookmarkId', () => {
  it('comment 更新成功: 200 + 更新後のレコードを返す', async () => {
    const id = await setupContent();
    const createRes = await request(app).post(`/api/contents/${id}/bookmarks`).send({ page: 3 });
    const bookmarkId: number = createRes.body.id;

    const res = await request(app)
      .patch(`/api/contents/${id}/bookmarks/${bookmarkId}`)
      .send({ comment: '新しいコメント' });

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(bookmarkId);
    expect(res.body.comment).toBe('新しいコメント');
    expect(res.body.positionStart).toBe(3);
  });

  it('comment を null に更新（コメント削除）', async () => {
    const id = await setupContent();
    const createRes = await request(app)
      .post(`/api/contents/${id}/bookmarks`)
      .send({ page: 3, comment: 'before' });
    const bookmarkId: number = createRes.body.id;

    const res = await request(app)
      .patch(`/api/contents/${id}/bookmarks/${bookmarkId}`)
      .send({ comment: null });

    expect(res.status).toBe(200);
    expect(res.body.comment).toBeNull();
  });

  it('存在しない bookmarkId → 404', async () => {
    const id = await setupContent();
    const res = await request(app)
      .patch(`/api/contents/${id}/bookmarks/99999`)
      .send({ comment: 'x' });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Bookmark not found');
  });

  it('別 content の bookmark → 404', async () => {
    const id1 = await setupContent();
    const id2 = await setupContent();
    const createRes = await request(app).post(`/api/contents/${id1}/bookmarks`).send({ page: 5 });
    const bookmarkId: number = createRes.body.id;

    const res = await request(app)
      .patch(`/api/contents/${id2}/bookmarks/${bookmarkId}`)
      .send({ comment: 'x' });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Bookmark not found');
  });

  it('comment が number 型 → 400', async () => {
    const id = await setupContent();
    const createRes = await request(app).post(`/api/contents/${id}/bookmarks`).send({ page: 1 });
    const bookmarkId: number = createRes.body.id;

    const res = await request(app)
      .patch(`/api/contents/${id}/bookmarks/${bookmarkId}`)
      .send({ comment: 123 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid comment');
  });

  it('NaN id → 400', async () => {
    const res = await request(app).patch('/api/contents/abc/bookmarks/1').send({ comment: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid id');
  });
});

describe('DELETE /api/contents/:id/bookmarks/:bookmarkId', () => {
  it('削除成功: 200 { success: true } で DB から消える', async () => {
    const id = await setupContent();
    const createRes = await request(app).post(`/api/contents/${id}/bookmarks`).send({ page: 7 });
    const bookmarkId: number = createRes.body.id;

    const res = await request(app).delete(`/api/contents/${id}/bookmarks/${bookmarkId}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const count = await db.contentBookmark.count({ where: { id: bookmarkId } });
    expect(count).toBe(0);
  });

  it('存在しない bookmarkId → 404', async () => {
    const id = await setupContent();
    const res = await request(app).delete(`/api/contents/${id}/bookmarks/99999`);
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Bookmark not found');
  });

  it('別 content の bookmark を削除しようとする → 404', async () => {
    const id1 = await setupContent();
    const id2 = await setupContent();
    const createRes = await request(app).post(`/api/contents/${id1}/bookmarks`).send({ page: 5 });
    const bookmarkId: number = createRes.body.id;

    const res = await request(app).delete(`/api/contents/${id2}/bookmarks/${bookmarkId}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Bookmark not found');
  });
});

// ────────────────────────────────────────────
// ユーザー単位のスコープ（方式A）
// ────────────────────────────────────────────

describe('ブックマークのユーザースコープ', () => {
  const OTHER_USER_ID = 'other-user-fixture';

  // 別ユーザーとしてリクエストするアプリ。req.user だけ差し替える
  const otherApp = () => {
    const a = express();
    a.use(express.json());
    a.use(stubAuth({ id: OTHER_USER_ID, username: 'other' }));
    a.use('/api', createContentsBookmarksRouter(db));
    a.use(errorHandler);
    return a;
  };

  beforeEach(async () => {
    await ensureTestUser(db, OTHER_USER_ID);
  });

  it('作成したブックマークには操作者の userId が入る', async () => {
    const id = await setupContent();
    const res = await request(app).post(`/api/contents/${id}/bookmarks`).send({ page: 3 });
    expect(res.status).toBe(201);

    const saved = await db.contentBookmark.findUnique({ where: { id: res.body.id } });
    expect(saved?.userId).toBe(TEST_USER_ID);
  });

  // ID を推測して他人のブックマークを消せてしまう（IDOR）ことを防ぐ。
  // 存在を伏せるため 403 ではなく 404 を返す
  it('他ユーザーのブックマークは DELETE で 404', async () => {
    const id = await setupContent();
    const created = await request(app).post(`/api/contents/${id}/bookmarks`).send({ page: 4 });
    const bookmarkId: number = created.body.id;

    const res = await request(otherApp()).delete(`/api/contents/${id}/bookmarks/${bookmarkId}`);
    expect(res.status).toBe(404);

    // 実際に消えていないこと
    expect(await db.contentBookmark.count({ where: { id: bookmarkId } })).toBe(1);
  });

  it('他ユーザーのブックマークは PATCH で 404', async () => {
    const id = await setupContent();
    const created = await request(app).post(`/api/contents/${id}/bookmarks`).send({ page: 4 });
    const bookmarkId: number = created.body.id;

    const res = await request(otherApp())
      .patch(`/api/contents/${id}/bookmarks/${bookmarkId}`)
      .send({ comment: '乗っ取り' });
    expect(res.status).toBe(404);

    const saved = await db.contentBookmark.findUnique({ where: { id: bookmarkId } });
    expect(saved?.comment).toBeNull();
  });

  it('同じ作品に対して2ユーザーが独立してブックマークを持てる', async () => {
    const id = await setupContent();
    await request(app).post(`/api/contents/${id}/bookmarks`).send({ page: 1 });
    await request(otherApp()).post(`/api/contents/${id}/bookmarks`).send({ page: 2 });

    expect(await db.contentBookmark.count({ where: { userId: TEST_USER_ID } })).toBe(1);
    expect(await db.contentBookmark.count({ where: { userId: OTHER_USER_ID } })).toBe(1);
  });
});

// @vitest-environment node
/**
 * ブックマークリストの書き込みが SSE の合図（bookmarkLists）に結びつく結合テスト。
 * signal ミドルウェアと本物のルーターを組み、成功した書き込みだけが publish されることを固定する。
 * 専用 test275.db（ブックマークリストを消すため、他のテストと DB を共有しない）。
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createTestDb } from '../test/createTestApp';
import { stubAuth, ensureTestUser } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { createServerEventSignal } from '../middleware/serverEventSignal';
import { createBookmarkListsRouter } from './bookmarkLists';

const db = createTestDb('test275.db');
const OWNER = 'bmlsse-owner';
const publish = vi.fn<(name: 'inbox' | 'bookmarkLists') => void>();

const app = express();
app.use(express.json());
app.use(stubAuth({ id: OWNER, role: 'user' }));
app.use('/api', createServerEventSignal({ publish }));
app.use('/api', createBookmarkListsRouter(db));
app.use(errorHandler);

const cleanup = () => db.bookmarkList.deleteMany({ where: { userId: OWNER } });

beforeAll(async () => {
  await ensureTestUser(db, OWNER, 'user');
});
beforeEach(async () => {
  await cleanup();
  publish.mockClear();
});
afterEach(cleanup);

describe('ブックマークリストの書き込みと SSE の合図', () => {
  it('POST /bookmark-lists の成功で bookmarkLists を 1 回 publish する', async () => {
    const res = await request(app).post('/api/bookmark-lists').send({ name: '新規' });
    expect(res.status).toBeLessThan(300);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('bookmarkLists', null);
  });

  it('PATCH /bookmark-lists/:id の成功で publish する', async () => {
    const list = await db.bookmarkList.create({ data: { userId: OWNER, name: 'A' } });
    const res = await request(app).patch(`/api/bookmark-lists/${list.id}`).send({ isShared: true });
    expect(res.status).toBe(200);
    expect(publish).toHaveBeenCalledWith('bookmarkLists', null);
  });

  it('DELETE /bookmark-lists/:id の成功で publish する', async () => {
    const list = await db.bookmarkList.create({ data: { userId: OWNER, name: 'A' } });
    const res = await request(app).delete(`/api/bookmark-lists/${list.id}`);
    expect(res.status).toBe(200);
    expect(publish).toHaveBeenCalledWith('bookmarkLists', null);
  });

  it('失敗（4xx）では publish しない', async () => {
    const bad = await request(app).post('/api/bookmark-lists').send({});
    expect(bad.status).toBeGreaterThanOrEqual(400);
    const missing = await request(app).delete('/api/bookmark-lists/99999999');
    expect(missing.status).toBeGreaterThanOrEqual(400);
    expect(publish).not.toHaveBeenCalled();
  });

  it('GET と並べ替え（PUT /order）は publish しない', async () => {
    await request(app).get('/api/bookmark-lists');
    await request(app).put('/api/bookmark-lists/order').send({ ids: [] });
    expect(publish).not.toHaveBeenCalled();
  });
});

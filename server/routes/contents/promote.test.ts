// @vitest-environment node
/**
 * POST /contents/:id/promote のテスト。入れ替えの中身は applyPromote.test.ts が持つので、
 * ここは API の契約（200 のキー / 400 / 404 / 409 とメッセージ）だけを確かめる。
 * content を無条件 deleteMany するため専用 numbered DB（test241）を使う。
 */
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsPromoteRouter } from './promote';

const db = createTestDb('test241.db');
let dataDir: string;
let app: express.Application;

const make = async (title: string, over: Record<string, unknown> = {}): Promise<number> =>
  (await db.content.create({ data: { title, contentTypeId: 'manga', ...over } })).id;

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-promote-route-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsPromoteRouter(db, dataDir));
  app.use(errorHandler);
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

describe('POST /api/contents/:id/promote', () => {
  it('200: 入れ替えて { mainId, previousMainId, rewrittenArticles, failedArticleIds } を返す', async () => {
    const main = await make('本体');
    const target = await make('差分', { parentContentId: main });
    const res = await request(app).post(`/api/contents/${target}/promote`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      mainId: target,
      previousMainId: main,
      rewrittenArticles: 0,
      failedArticleIds: []
    });
    const nm = await db.content.findUniqueOrThrow({ where: { id: target } });
    expect(nm.parentContentId).toBeNull();
    expect(nm.title).toBe('本体');
  });

  it('400: 既に本体', async () => {
    const main = await make('本体');
    const res = await request(app).post(`/api/contents/${main}/promote`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('既に本体です');
  });

  it('404: 作品が無い / 400: 不正な id', async () => {
    expect((await request(app).post('/api/contents/999999/promote')).status).toBe(404);
    expect((await request(app).post('/api/contents/abc/promote')).status).toBe(400);
  });

  it('409: ゴミ箱 / 処理中 / 実体の貸し借り（理由は error に入る）', async () => {
    const trashedMain = await make('m1', { deletedAt: new Date() });
    const t1 = await make('t1', { parentContentId: trashedMain });
    expect((await request(app).post(`/api/contents/${t1}/promote`)).status).toBe(409);

    const main2 = await make('m2');
    const t2 = await make('t2', { parentContentId: main2 });
    fs.mkdirSync(path.join(dataDir, '.staging', String(t2)), { recursive: true });
    fs.writeFileSync(path.join(dataDir, '.staging', String(t2), 'a.bin'), 'x');
    expect((await request(app).post(`/api/contents/${t2}/promote`)).status).toBe(409);

    const other = await make('other');
    const main3 = await make('m3');
    const t3 = await make('t3', { parentContentId: main3, fileSourceContentId: other });
    const res = await request(app).post(`/api/contents/${t3}/promote`);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('実体の貸し借りがある作品は入れ替えられません');
  });
});

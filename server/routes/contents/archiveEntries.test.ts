// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// zip を実際に開かせないための mock。parseFileIndexParam のような純粋関数は
// 本物を使う（このテストが確かめたいのは `?fileIndex=` の解釈を含む経路そのもの）
vi.mock('../../helpers/archiveEntries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../helpers/archiveEntries')>()),
  isArchiveFile: vi.fn((fileName: string) => /\.(cbz|zip)$/i.test(fileName)),
  getArchiveEntries: vi.fn().mockResolvedValue([
    { name: 'page001.jpg', size: 1024 },
    { name: 'page002.jpg', size: 2048 }
  ])
}));

import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import path from 'path';
import { createContentsRouter } from '../contents';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test18.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsRouter(db, '/tmp/test-data'));

let contentId: number;

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  const content = await db.content.create({
    data: {
      title: 'テスト漫画',
      contentTypeId: 'manga',
      path: '/data/contents/test-manga/'
    }
  });
  await db.contentFile.createMany({
    data: [
      { contentId: content.id, fileIndex: 0, fileName: 'chapter01.cbz' },
      { contentId: content.id, fileIndex: 1, fileName: 'chapter02.cbz' },
      { contentId: content.id, fileIndex: 2, fileName: 'cover.jpg' }
    ]
  });
  contentId = content.id;
});

afterEach(async () => {
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
});

describe('GET /api/contents/:id/archive-entries', () => {
  it('アーカイブファイルのエントリ一覧を返す', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/archive-entries`);
    expect(res.status).toBe(200);
    expect(res.body.files).toHaveLength(2);
    expect(res.body.files[0].fileIndex).toBe(0);
    expect(res.body.files[0].entries).toEqual([
      { name: 'page001.jpg', size: 1024 },
      { name: 'page002.jpg', size: 2048 }
    ]);
  });

  it('path が null のコンテンツは空配列を返す', async () => {
    const noPathContent = await db.content.create({
      data: { title: 'パスなし', contentTypeId: 'manga' }
    });
    const res = await request(app).get(`/api/contents/${noPathContent.id}/archive-entries`);
    expect(res.status).toBe(200);
    expect(res.body.files).toEqual([]);
    await db.content.delete({ where: { id: noPathContent.id } });
  });

  it('存在しない id は 404 を返す', async () => {
    const res = await request(app).get('/api/contents/99999/archive-entries');
    expect(res.status).toBe(404);
  });

  it('アーカイブ以外のファイルは含まない（jpg は除外）', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/archive-entries`);
    const fileIndices = res.body.files.map((f: { fileIndex: number }) => f.fileIndex);
    expect(fileIndices).not.toContain(2); // cover.jpg の fileIndex=2 は除外
  });
});

describe('GET /api/contents/:id/archive-entries?fileIndex=', () => {
  it('未指定なら従来どおり全件を返す（編集画面が全件版の消費者）', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/archive-entries`);
    expect(res.status).toBe(200);
    expect(res.body.files.map((f: { fileIndex: number }) => f.fileIndex)).toEqual([0, 1]);
  });

  it('指定するとその 1 件だけを返す', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/archive-entries?fileIndex=1`);
    expect(res.status).toBe(200);
    expect(res.body.files).toHaveLength(1);
    expect(res.body.files[0].fileIndex).toBe(1);
    expect(res.body.files[0].entries).toEqual([
      { name: 'page001.jpg', size: 1024 },
      { name: 'page002.jpg', size: 2048 }
    ]);
  });

  it('fileIndex=0 も 1 件として扱う（0 を未指定に潰さない）', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/archive-entries?fileIndex=0`);
    expect(res.status).toBe(200);
    expect(res.body.files).toHaveLength(1);
    expect(res.body.files[0].fileIndex).toBe(0);
  });

  it('存在しない fileIndex は 200 + 空配列', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/archive-entries?fileIndex=99`);
    expect(res.status).toBe(200);
    expect(res.body.files).toEqual([]);
  });

  it('アーカイブでないスロットの fileIndex も 200 + 空配列', async () => {
    // fileIndex=2 は cover.jpg。全件版でも黙って落ちるスロットなので 404 にしない
    const res = await request(app).get(`/api/contents/${contentId}/archive-entries?fileIndex=2`);
    expect(res.status).toBe(200);
    expect(res.body.files).toEqual([]);
  });

  it('非負整数として読めない値は 400', async () => {
    for (const raw of ['abc', '-1', '1.5', '']) {
      const res = await request(app).get(
        `/api/contents/${contentId}/archive-entries?fileIndex=${raw}`
      );
      expect(res.status).toBe(400);
    }
  });

  it('重複指定は 400', async () => {
    const res = await request(app).get(
      `/api/contents/${contentId}/archive-entries?fileIndex=0&fileIndex=1`
    );
    expect(res.status).toBe(400);
  });

  it('不正な fileIndex は DB を引く前に 400（存在しない id でも 400）', async () => {
    const res = await request(app).get('/api/contents/99999/archive-entries?fileIndex=abc');
    expect(res.status).toBe(400);
  });
});

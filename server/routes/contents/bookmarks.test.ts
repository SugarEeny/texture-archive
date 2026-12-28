// @vitest-environment node
/**
 * Bookmarks ルートのテスト（動画の点/範囲ブックマーク拡張を中心に）
 * - POST /api/contents/:id/bookmarks
 *   - page のみ → 点ブックマーク（positionEnd=null）※既存互換
 *   - page + positionEnd → 範囲ブックマーク
 *   - positionEnd < page は 400 / 非整数は 400
 */
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createContentsBookmarksRouter } from './bookmarks';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

// 専用 DB（content を deleteMany するため共有 test.db を避け並列衝突を防ぐ）
const testDbPath = path.resolve(__dirname, '../../../prisma/test15.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsBookmarksRouter(db, '/tmp/test-data'));

let contentId: number;

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  await db.contentBookmark.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });
  const video = await db.content.create({
    data: { title: 'テスト動画', contentTypeId: 'video', path: 'test/v1' }
  });
  contentId = video.id;
  await db.contentFile.create({
    data: { contentId, fileIndex: 0, fileName: 'movie.mp4', length: 60000 }
  });
});

describe('POST /api/contents/:id/bookmarks（点/範囲）', () => {
  it('page のみ指定 → 点ブックマーク（positionEnd=null）', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/bookmarks`)
      .send({ page: 12345, comment: 'ここ' });
    expect(res.status).toBe(201);
    expect(res.body.positionStart).toBe(12345);
    expect(res.body.positionEnd).toBeNull();
    expect(res.body.comment).toBe('ここ');
  });

  it('page + positionEnd 指定 → 範囲ブックマーク', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/bookmarks`)
      .send({ page: 1000, positionEnd: 5000 });
    expect(res.status).toBe(201);
    expect(res.body.positionStart).toBe(1000);
    expect(res.body.positionEnd).toBe(5000);
  });

  it('positionEnd が positionStart 未満は 400', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/bookmarks`)
      .send({ page: 5000, positionEnd: 1000 });
    expect(res.status).toBe(400);
  });

  it('positionEnd が非整数は 400', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/bookmarks`)
      .send({ page: 1000, positionEnd: 1.5 });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/contents/:id/bookmarks（明示 fileIndex）', () => {
  beforeEach(async () => {
    await db.contentFile.create({
      data: { contentId, fileIndex: 1, fileName: 'movie2.mp4', length: 90000 }
    });
  });

  it('fileIndex=1 を指定すると res.body.fileIndex === 1', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/bookmarks`)
      .send({ page: 5000, fileIndex: 1 });
    expect(res.status).toBe(201);
    expect(res.body.fileIndex).toBe(1);
    expect(res.body.positionStart).toBe(5000);
  });

  it('fileIndex=0 は既存ファイルで成功', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/bookmarks`)
      .send({ page: 2000, fileIndex: 0 });
    expect(res.status).toBe(201);
    expect(res.body.fileIndex).toBe(0);
  });

  it('存在しない fileIndex=99 は 400', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/bookmarks`)
      .send({ page: 1000, fileIndex: 99 });
    expect(res.status).toBe(400);
  });

  it('負の fileIndex は 400', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/bookmarks`)
      .send({ page: 1000, fileIndex: -1 });
    expect(res.status).toBe(400);
  });
});

describe('kind="file"（曲単体のブックマーク）', () => {
  let audioId: number;

  beforeEach(async () => {
    await db.contentType.upsert({
      where: { id: 'audio' },
      create: { id: 'audio', name: '音声' },
      update: {}
    });
    const audio = await db.content.create({
      data: { title: 'アルバム', contentTypeId: 'audio', path: 'test/a1' }
    });
    audioId = audio.id;
    await db.contentFile.createMany({
      data: [
        { contentId: audioId, fileIndex: 0, fileName: 't0.mp3', length: 1000 },
        { contentId: audioId, fileIndex: 1, fileName: 't1.mp3', length: 1000 }
      ]
    });
  });

  const post = (id: number, body: object) =>
    request(app).post(`/api/contents/${id}/bookmarks`).send(body);

  it('作成は 201、page は無視して positionStart=0・positionEnd=null', async () => {
    const res = await post(audioId, { page: 9999, kind: 'file', fileIndex: 1, comment: 'c' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      kind: 'file',
      fileIndex: 1,
      positionStart: 0,
      positionEnd: null,
      filePath: 't1.mp3',
      comment: 'c'
    });
  });

  it('同じ曲への 2 回目は 200 で同じ id（冪等）', async () => {
    const a = await post(audioId, { page: 0, kind: 'file', fileIndex: 0 });
    const b = await post(audioId, { page: 0, kind: 'file', fileIndex: 0 });
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(b.body.id).toBe(a.body.id);
    expect(await db.contentBookmark.count({ where: { contentId: audioId } })).toBe(1);
  });

  it('同じ曲の位置ブックマークとは別物（既定は position）', async () => {
    const pos = await post(audioId, { page: 0, fileIndex: 0 });
    expect(pos.status).toBe(201);
    expect(pos.body.kind).toBe('position');
    const file = await post(audioId, { page: 0, kind: 'file', fileIndex: 0 });
    expect(file.status).toBe(201);
    expect(file.body.id).not.toBe(pos.body.id);
  });

  it('fileIndex なしは 400', async () => {
    expect((await post(audioId, { page: 0, kind: 'file' })).status).toBe(400);
  });

  it('positionEnd ありは 400', async () => {
    const res = await post(audioId, { page: 0, kind: 'file', fileIndex: 0, positionEnd: 100 });
    expect(res.status).toBe(400);
  });

  it('kind が列挙外は 400', async () => {
    expect((await post(audioId, { page: 0, kind: 'x', fileIndex: 0 })).status).toBe(400);
  });

  it('音声系でない作品（動画）は 400', async () => {
    expect((await post(contentId, { page: 0, kind: 'file', fileIndex: 0 })).status).toBe(400);
  });

  it('PATCH で kind="file" の行に positionEnd を付けると 400、comment は更新できる', async () => {
    const created = await post(audioId, { page: 0, kind: 'file', fileIndex: 0 });
    const url = `/api/contents/${audioId}/bookmarks/${created.body.id}`;
    expect((await request(app).patch(url).send({ positionEnd: 500 })).status).toBe(400);
    const ok = await request(app).patch(url).send({ comment: 'm', kind: 'position' });
    expect(ok.status).toBe(200);
    expect(ok.body.comment).toBe('m');
    expect(ok.body.kind).toBe('file');
  });
});

describe('POST /api/contents/:id/bookmarks（ページで数える作品）', () => {
  // ページは 1 始まり。範囲外を通すとアンカーの解決が握りつぶされ、どのページか分からない行ができる
  async function imageWork() {
    await db.contentType.upsert({
      where: { id: 'image' },
      create: { id: 'image', name: '画像' },
      update: {}
    });
    const c = await db.content.create({
      data: { title: '画像集', contentTypeId: 'image', path: 'test/i1' }
    });
    await db.contentFile.createMany({
      data: ['a.png', 'b.png', 'c.png'].map((fileName, fileIndex) => ({
        contentId: c.id,
        fileIndex,
        fileName
      }))
    });
    return c.id;
  }
  const post = (id: number, body: object) =>
    request(app).post(`/api/contents/${id}/bookmarks`).send(body);

  it('page 0 と総ページ数を超える page は 400 で、行を作らない', async () => {
    const id = await imageWork();
    expect((await post(id, { page: 0 })).status).toBe(400);
    expect((await post(id, { page: 4 })).status).toBe(400);
    expect(await db.contentBookmark.count({ where: { contentId: id } })).toBe(0);
  });

  it('範囲内の page はそのページのファイルに付く', async () => {
    const id = await imageWork();
    const res = await post(id, { page: 3 });
    expect(res.status).toBe(201);
    expect(res.body.filePath).toBe('c.png');
  });
});

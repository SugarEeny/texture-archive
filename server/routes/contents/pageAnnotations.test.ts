// @vitest-environment node
/**
 * PageAnnotations ルートのテスト
 * - GET /api/contents/:id/page-annotations  — 一覧取得
 * - PUT /api/contents/:id/page-annotations/:page — 保存（upsert）
 *   - score のみ / tags のみ / 両方 / クリアで行削除
 *   - cbz (entryIndex 有) / image (entryIndex = null) 双方
 *   - tag name による自動作成
 *   - 不正値のバリデーション
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../helpers/bookmarkAnchor', () => ({
  resolvePageAnchor: vi.fn()
}));
vi.mock('../../helpers/viewerPaging', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../helpers/viewerPaging')>();
  return {
    ...actual,
    resolvePageLocation: vi.fn(),
    isViewableContentType: vi.fn().mockReturnValue(true),
    computeTotalPages: vi.fn()
  };
});

import request from 'supertest';
import express from 'express';
import { stubAuth } from '../../test/stubAuth';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createContentsPageAnnotationsRouter } from './pageAnnotations';
import { resolvePageAnchor } from '../../helpers/bookmarkAnchor';
import {
  isViewableContentType,
  computeTotalPages,
  resolvePageLocation
} from '../../helpers/viewerPaging';

const testDbPath = path.resolve(__dirname, '../../../prisma/test22.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsPageAnnotationsRouter(db, '/tmp/test-data'));

let contentId: number;
let imageContentId: number;

beforeEach(async () => {
  await db.contentAnnotationTag.deleteMany();
  await db.contentAnnotation.deleteMany();
  await db.tag.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: 'イラスト' },
    update: {}
  });
  const manga = await db.content.create({
    data: { title: 'テスト漫画', contentTypeId: 'manga', path: 'test/1' }
  });
  contentId = manga.id;
  await db.contentFile.create({
    data: { contentId, fileIndex: 0, fileName: '1.cbz', length: 10 }
  });

  const image = await db.content.create({
    data: { title: 'テスト画像', contentTypeId: 'image', path: 'test/2' }
  });
  imageContentId = image.id;
  await db.contentFile.create({
    data: { contentId: imageContentId, fileIndex: 0, fileName: 'a.jpg', length: null }
  });
  await db.contentFile.create({
    data: { contentId: imageContentId, fileIndex: 1, fileName: 'b.jpg', length: null }
  });

  vi.mocked(resolvePageAnchor).mockImplementation(async (_content, page) => ({
    filePath: '1.cbz',
    fileName: `entry${page - 1}.jpg`,
    fileIndex: 0
  }));
  vi.mocked(resolvePageLocation).mockImplementation((_content, page) => ({
    fileIndex: 0,
    entryIndex: page - 1,
    absolutePath: '/tmp/test/1.cbz'
  }));
  vi.mocked(isViewableContentType).mockReturnValue(true);
  vi.mocked(computeTotalPages).mockReturnValue(10);
});

describe('GET /api/contents/:id/page-annotations', () => {
  it('注釈が無い場合は空配列を返す', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/page-annotations`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('注釈があれば page / score / tags を返す', async () => {
    const ann = await db.contentAnnotation.create({
      data: {
        contentId,
        fileIndex: 0,
        entryIndex: 2,
        score: 4,
        filePath: '1.cbz',
        fileName: 'entry2.jpg'
      }
    });
    const tag = await db.tag.create({ data: { title: 'テストタグ' } });
    await db.contentAnnotationTag.create({ data: { annotationId: ann.id, tagId: tag.id } });

    vi.mocked(computeTotalPages).mockReturnValue(10);

    const res = await request(app).get(`/api/contents/${contentId}/page-annotations`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].score).toBe(4);
    expect(res.body[0].tags).toHaveLength(1);
    expect(res.body[0].tags[0].title).toBe('テストタグ');
    expect(typeof res.body[0].page).toBe('number');
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app).get('/api/contents/9999/page-annotations');
    expect(res.status).toBe(404);
  });
});

describe('PUT /api/contents/:id/page-annotations/:page', () => {
  it('score のみ指定で新規作成', async () => {
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-annotations/3`)
      .send({ score: 5 });
    expect(res.status).toBe(200);
    expect(res.body.score).toBe(5);
    expect(res.body.tags).toEqual([]);
    expect(res.body.page).toBe(3);
  });

  it('tags のみ指定で新規作成（name から自動生成）', async () => {
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-annotations/1`)
      .send({ tags: [{ name: '自動タグ' }] });
    expect(res.status).toBe(200);
    expect(res.body.tags).toHaveLength(1);
    expect(res.body.tags[0].title).toBe('自動タグ');

    const tag = await db.tag.findFirst({ where: { title: '自動タグ' } });
    expect(tag).not.toBeNull();
  });

  it('既存注釈を更新（score 変更）', async () => {
    await request(app).put(`/api/contents/${contentId}/page-annotations/3`).send({ score: 3 });
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-annotations/3`)
      .send({ score: 5 });
    expect(res.status).toBe(200);
    expect(res.body.score).toBe(5);

    const count = await db.contentAnnotation.count({ where: { contentId } });
    expect(count).toBe(1);
  });

  it('score=null & tags=[] でクリア → 行が削除される', async () => {
    await request(app).put(`/api/contents/${contentId}/page-annotations/3`).send({ score: 3 });
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-annotations/3`)
      .send({ score: null, tags: [] });
    expect(res.status).toBe(200);

    const count = await db.contentAnnotation.count({ where: { contentId } });
    expect(count).toBe(0);
  });

  it('image タイプ（entryIndex=null）で正しく upsert', async () => {
    vi.mocked(resolvePageAnchor).mockResolvedValueOnce({
      filePath: 'a.jpg',
      fileName: null,
      fileIndex: 0
    });
    vi.mocked(computeTotalPages).mockReturnValue(2);

    const res = await request(app)
      .put(`/api/contents/${imageContentId}/page-annotations/1`)
      .send({ score: 4 });
    expect(res.status).toBe(200);
    expect(res.body.score).toBe(4);
  });

  it('score が範囲外（6）は 400', async () => {
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-annotations/1`)
      .send({ score: 6 });
    expect(res.status).toBe(400);
  });

  it('page が 0 以下は 400', async () => {
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-annotations/0`)
      .send({ score: 3 });
    expect(res.status).toBe(400);
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app).put('/api/contents/9999/page-annotations/1').send({ score: 3 });
    expect(res.status).toBe(404);
  });
});

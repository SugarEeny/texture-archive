// @vitest-environment node
/**
 * PageAttributes ルートのテスト（ComicInfo.xml <Page> 相当の疎な表）
 * - GET /api/contents/:id/page-attributes  — 一覧取得（page 昇順・DB 行のみ）
 * - PUT /api/contents/:id/page-attributes/:page — 部分更新（upsert）
 *   - 省略キーは現状維持 / null は既定へ
 *   - 3値すべて既定になったら行を削除
 *   - cbz (entryIndex 有) / image (entryIndex = null) 双方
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
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createContentsPageAttributesRouter } from './pageAttributes';
import { resolvePageAnchor } from '../../helpers/bookmarkAnchor';
import {
  isViewableContentType,
  computeTotalPages,
  resolvePageLocation
} from '../../helpers/viewerPaging';

const testDbPath = path.resolve(__dirname, '../../../prisma/test150.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use('/api', createContentsPageAttributesRouter(db, '/tmp/test-data'));

let contentId: number;
let imageContentId: number;
let deletedContentId: number;

beforeEach(async () => {
  await db.contentPageAttribute.deleteMany();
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
  await db.contentType.upsert({
    where: { id: 'novel' },
    create: { id: 'novel', name: '小説' },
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

  const deleted = await db.content.create({
    data: {
      title: '削除済み',
      contentTypeId: 'manga',
      path: 'test/3',
      deletedAt: new Date()
    }
  });
  deletedContentId = deleted.id;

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

describe('GET /api/contents/:id/page-attributes', () => {
  it('行が無ければ空配列を返す', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/page-attributes`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ attributes: [] });
  });

  it('行があれば page 昇順で type / doublePage / bookmark を返す', async () => {
    await db.contentPageAttribute.create({
      data: { contentId, fileIndex: 0, entryIndex: 4, type: 'Story', bookmark: '第二章' }
    });
    await db.contentPageAttribute.create({
      data: { contentId, fileIndex: 0, entryIndex: 0, type: 'FrontCover', doublePage: true }
    });

    const res = await request(app).get(`/api/contents/${contentId}/page-attributes`);
    expect(res.status).toBe(200);
    expect(res.body.attributes).toHaveLength(2);
    expect(res.body.attributes[0].page).toBe(1);
    expect(res.body.attributes[0].type).toBe('FrontCover');
    expect(res.body.attributes[0].doublePage).toBe(true);
    expect(res.body.attributes[1].page).toBe(5);
    expect(res.body.attributes[1].bookmark).toBe('第二章');
  });

  it('ページ番号に解決できない行は返さない', async () => {
    // entryIndex=99 は resolvePageLocation のモック（page-1）では作られない位置
    await db.contentPageAttribute.create({
      data: { contentId, fileIndex: 0, entryIndex: 99, type: 'Story' }
    });
    const res = await request(app).get(`/api/contents/${contentId}/page-attributes`);
    expect(res.status).toBe(200);
    expect(res.body.attributes).toEqual([]);
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app).get('/api/contents/9999/page-attributes');
    expect(res.status).toBe(404);
  });

  it('削除済みコンテンツは 404', async () => {
    const res = await request(app).get(`/api/contents/${deletedContentId}/page-attributes`);
    expect(res.status).toBe(404);
  });

  it('非対応コンテンツタイプは空配列（ビューアーは種別が分かる前に先読みするので 400 にしない）', async () => {
    vi.mocked(isViewableContentType).mockReturnValue(false);
    const res = await request(app).get(`/api/contents/${contentId}/page-attributes`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ attributes: [] });
  });
});

describe('PUT /api/contents/:id/page-attributes/:page', () => {
  it('type のみ指定で新規作成', async () => {
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-attributes/1`)
      .send({ type: 'FrontCover' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ page: 1, type: 'FrontCover', doublePage: null, bookmark: null });

    const row = await db.contentPageAttribute.findFirst({ where: { contentId } });
    expect(row?.type).toBe('FrontCover');
  });

  it('image タイプ（entryIndex=null）で正しく upsert できる', async () => {
    vi.mocked(resolvePageAnchor).mockResolvedValueOnce({
      filePath: 'a.jpg',
      fileName: null,
      fileIndex: 0
    });
    vi.mocked(resolvePageLocation).mockReturnValueOnce({
      fileIndex: 0,
      entryIndex: null,
      absolutePath: '/tmp/test/a.jpg'
    });
    vi.mocked(computeTotalPages).mockReturnValue(2);

    const res = await request(app)
      .put(`/api/contents/${imageContentId}/page-attributes/1`)
      .send({ doublePage: false });
    expect(res.status).toBe(200);
    expect(res.body.doublePage).toBe(false);

    const row = await db.contentPageAttribute.findFirst({
      where: { contentId: imageContentId, entryIndex: null }
    });
    expect(row).not.toBeNull();
  });

  it('部分更新: 省略したキーは現状維持される', async () => {
    await request(app)
      .put(`/api/contents/${contentId}/page-attributes/2`)
      .send({ type: 'Story', doublePage: true, bookmark: '第一章' });

    const res = await request(app)
      .put(`/api/contents/${contentId}/page-attributes/2`)
      .send({ doublePage: false });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      page: 2,
      type: 'Story',
      doublePage: false,
      bookmark: '第一章'
    });
  });

  it('3値すべて既定（null）になったら行が削除される', async () => {
    await request(app)
      .put(`/api/contents/${contentId}/page-attributes/2`)
      .send({ type: 'Story', doublePage: true, bookmark: '第一章' });

    const res = await request(app).put(`/api/contents/${contentId}/page-attributes/2`).send({
      type: null,
      doublePage: null,
      bookmark: null
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ page: 2, type: null, doublePage: null, bookmark: null });

    const count = await db.contentPageAttribute.count({ where: { contentId } });
    expect(count).toBe(0);
  });

  it('行が無い状態で全 null を PUT しても何も作らず全 null を返す', async () => {
    const res = await request(app).put(`/api/contents/${contentId}/page-attributes/3`).send({
      type: null,
      doublePage: null,
      bookmark: null
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ page: 3, type: null, doublePage: null, bookmark: null });

    const count = await db.contentPageAttribute.count({ where: { contentId } });
    expect(count).toBe(0);
  });

  it('固定語彙外の type は 400', async () => {
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-attributes/1`)
      .send({ type: 'Cover' });
    expect(res.status).toBe(400);
  });

  it('未知キーは 400', async () => {
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-attributes/1`)
      .send({ foo: 'bar' });
    expect(res.status).toBe(400);
  });

  it('page が範囲外は 400', async () => {
    vi.mocked(computeTotalPages).mockReturnValue(3);
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-attributes/99`)
      .send({ type: 'Story' });
    expect(res.status).toBe(400);
  });

  it('page が 0 以下は 400', async () => {
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-attributes/0`)
      .send({ type: 'Story' });
    expect(res.status).toBe(400);
  });

  it('非対応コンテンツタイプは 400', async () => {
    vi.mocked(isViewableContentType).mockReturnValue(false);
    const res = await request(app)
      .put(`/api/contents/${contentId}/page-attributes/1`)
      .send({ type: 'Story' });
    expect(res.status).toBe(400);
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app)
      .put('/api/contents/9999/page-attributes/1')
      .send({ type: 'Story' });
    expect(res.status).toBe(404);
  });

  it('削除済みコンテンツは 404', async () => {
    const res = await request(app)
      .put(`/api/contents/${deletedContentId}/page-attributes/1`)
      .send({ type: 'Story' });
    expect(res.status).toBe(404);
  });

  it('不正な id は 400', async () => {
    const res = await request(app)
      .put('/api/contents/abc/page-attributes/1')
      .send({ type: 'Story' });
    expect(res.status).toBe(400);
  });
});

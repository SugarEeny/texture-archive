// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import path from 'path';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsPageMetasRouter } from './pageMetas';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test28.db');
const db = createDb(`file:${testDbPath}`);

let app: express.Application;
let contentId: number;

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });

  const content = await db.content.create({
    data: { title: 'テスト漫画', contentTypeId: 'manga' }
  });
  contentId = content.id;

  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsPageMetasRouter(db));
  app.use(errorHandler);
});

afterEach(async () => {
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
});

describe('GET /api/contents/:id/page-metas', () => {
  it('image_metas 未登録 → 200 + metas: []', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/page-metas`);
    expect(res.status).toBe(200);
    expect(res.body.metas).toEqual([]);
  });

  it('3 件登録 → page 1,2,3 に対応する width/height/filePath/fileName を返す', async () => {
    await db.imageMeta.createMany({
      data: [
        {
          contentId,
          fileIndex: 0,
          entryIndex: 0,
          pHash64: '0'.repeat(16),
          pHash256: '0'.repeat(64),
          width: 800,
          height: 1200,
          filePath: '1.cbz',
          fileName: '001.jpg'
        },
        {
          contentId,
          fileIndex: 0,
          entryIndex: 1,
          pHash64: '1'.repeat(16),
          pHash256: '1'.repeat(64),
          width: 1600,
          height: 1200,
          filePath: '1.cbz',
          fileName: '002.jpg'
        },
        {
          contentId,
          fileIndex: 0,
          entryIndex: 2,
          pHash64: '2'.repeat(16),
          pHash256: '2'.repeat(64),
          width: 800,
          height: 1200,
          filePath: '1.cbz',
          fileName: null
        }
      ]
    });

    const res = await request(app).get(`/api/contents/${contentId}/page-metas`);
    expect(res.status).toBe(200);
    expect(res.body.metas).toHaveLength(3);
    expect(res.body.metas[0]).toEqual({
      page: 1,
      width: 800,
      height: 1200,
      filePath: '1.cbz',
      fileName: '001.jpg'
    });
    expect(res.body.metas[1]).toEqual({
      page: 2,
      width: 1600,
      height: 1200,
      filePath: '1.cbz',
      fileName: '002.jpg'
    });
    expect(res.body.metas[2]).toEqual({
      page: 3,
      width: 800,
      height: 1200,
      filePath: '1.cbz',
      fileName: null
    });
  });

  it('width/height が null のエントリ → null のまま返す（filePath/fileName も null）', async () => {
    await db.imageMeta.create({
      data: {
        contentId,
        fileIndex: 0,
        entryIndex: 0,
        pHash64: '0'.repeat(16),
        pHash256: '0'.repeat(64),
        width: null,
        height: null
      }
    });

    const res = await request(app).get(`/api/contents/${contentId}/page-metas`);
    expect(res.status).toBe(200);
    expect(res.body.metas[0]).toEqual({
      page: 1,
      width: null,
      height: null,
      filePath: null,
      fileName: null
    });
  });

  it('id が NaN → 400', async () => {
    const res = await request(app).get('/api/contents/abc/page-metas');
    expect(res.status).toBe(400);
  });

  it('存在しない id → 404', async () => {
    const res = await request(app).get('/api/contents/99999/page-metas');
    expect(res.status).toBe(404);
  });

  it('fileIndex / entryIndex 昇順で並ぶ（image タイプ: fileIndex=0,1,2, entryIndex=null）', async () => {
    await db.contentType.upsert({
      where: { id: 'image' },
      create: { id: 'image', name: 'イラスト' },
      update: {}
    });
    const imageContent = await db.content.create({
      data: { title: 'イラスト集', contentTypeId: 'image' }
    });
    await db.imageMeta.createMany({
      data: [
        {
          contentId: imageContent.id,
          fileIndex: 2,
          entryIndex: null,
          pHash64: '0'.repeat(16),
          pHash256: '0'.repeat(64),
          width: 800,
          height: 600
        },
        {
          contentId: imageContent.id,
          fileIndex: 0,
          entryIndex: null,
          pHash64: '1'.repeat(16),
          pHash256: '1'.repeat(64),
          width: 1200,
          height: 900
        },
        {
          contentId: imageContent.id,
          fileIndex: 1,
          entryIndex: null,
          pHash64: '2'.repeat(16),
          pHash256: '2'.repeat(64),
          width: 1000,
          height: 800
        }
      ]
    });

    const res = await request(app).get(`/api/contents/${imageContent.id}/page-metas`);
    expect(res.status).toBe(200);
    expect(res.body.metas).toHaveLength(3);
    expect(res.body.metas[0]).toMatchObject({ page: 1, width: 1200, height: 900 });
    expect(res.body.metas[1]).toMatchObject({ page: 2, width: 1000, height: 800 });
    expect(res.body.metas[2]).toMatchObject({ page: 3, width: 800, height: 600 });
  });

  // 描画できない psd など、ImageMeta が欠けたページがあっても後ろのページ番号をずらさない。
  // ビューアーは page をキーに寸法を引くので、ずれると別ページの寸法で枠が作られる
  it('単体ファイルのページは fileIndex + 1、途中が欠けても詰めない', async () => {
    await db.imageMeta.createMany({
      data: [0, 2].map((fileIndex) => ({
        contentId,
        fileIndex,
        entryIndex: null,
        pHash64: '0'.repeat(16),
        pHash256: '0'.repeat(64),
        width: 100 + fileIndex,
        height: 200,
        filePath: `${fileIndex}.png`,
        fileName: null
      }))
    });

    const res = await request(app).get(`/api/contents/${contentId}/page-metas`);

    expect(res.body.metas.map((m: { page: number; width: number }) => [m.page, m.width])).toEqual([
      [1, 100],
      [3, 102]
    ]);
  });

  it('cbz / PDF のページは entryIndex + 1、途中が欠けても詰めない', async () => {
    await db.imageMeta.createMany({
      data: [0, 3].map((entryIndex) => ({
        contentId,
        fileIndex: 0,
        entryIndex,
        pHash64: '0'.repeat(16),
        pHash256: '0'.repeat(64),
        width: 100 + entryIndex,
        height: 200,
        filePath: '1.cbz',
        fileName: `${entryIndex}.jpg`
      }))
    });

    const res = await request(app).get(`/api/contents/${contentId}/page-metas`);

    expect(res.body.metas.map((m: { page: number }) => m.page)).toEqual([1, 4]);
  });
});

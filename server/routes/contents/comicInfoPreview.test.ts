// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { createContentsComicInfoPreviewRouter } from './comicInfoPreview';

const db = createTestDb('test152.db');
const dataDir = '/tmp/comicInfoPreview-test';

let app: express.Application;

beforeEach(async () => {
  await ensureTestUser(db);
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['video', '動画']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }

  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsComicInfoPreviewRouter(db, dataDir));
  app.use(errorHandler);
});

async function createMangaContent(files = [{ fileIndex: 0, fileName: '1.cbz', length: 3 }]) {
  const content = await db.content.create({
    data: {
      title: 'テスト漫画',
      contentTypeId: 'manga',
      path: 'test/1',
      contentFiles: { create: files }
    }
  });
  return content.id;
}

describe('GET /api/contents/:id/comic-info/preview', () => {
  it('対象の作品なら xml と dropped・existing・currentHash を返す', async () => {
    const contentId = await createMangaContent();

    const res = await request(app).get(`/api/contents/${contentId}/comic-info/preview`);

    expect(res.status).toBe(200);
    expect(res.body.xml).toMatch(/^<\?xml/);
    expect(res.body.xml).toContain('<PageCount>3</PageCount>');
    expect(res.body.reason).toBeNull();
    expect(res.body.dropped).toEqual({ creators: [], tags: [], pageTypes: [] });
    // 実体の cbz を置いていないので既存 ComicInfo は無い扱いに縮退する
    expect(res.body.existing).toBe('none');
    expect(res.body.currentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(res.body.writtenHash).toBeNull();
    expect(res.body.writtenAt).toBeNull();
  });

  it('対象外の種別（video）は 200 で xml:null・reason:unsupported', async () => {
    const content = await db.content.create({
      data: {
        title: 'テスト動画',
        contentTypeId: 'video',
        path: 'test/2',
        contentFiles: { create: [{ fileIndex: 0, fileName: '1.mp4', length: 1 }] }
      }
    });

    const res = await request(app).get(`/api/contents/${content.id}/comic-info/preview`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      xml: null,
      reason: 'unsupported',
      dropped: { creators: [], tags: [], pageTypes: [] },
      existing: 'none',
      currentHash: null,
      writtenHash: null,
      writtenAt: null
    });
  });

  it('writtenHash/writtenAt は DB の値をそのまま返す（writtenAt は ISO 文字列）', async () => {
    const contentId = await createMangaContent();
    const writtenAt = new Date('2024-05-06T07:08:09.000Z');
    await db.content.update({
      where: { id: contentId },
      data: { comicInfoWrittenHash: 'deadbeef', comicInfoWrittenAt: writtenAt }
    });

    const res = await request(app).get(`/api/contents/${contentId}/comic-info/preview`);

    expect(res.status).toBe(200);
    expect(res.body.writtenHash).toBe('deadbeef');
    expect(res.body.writtenAt).toBe(writtenAt.toISOString());
  });

  it('複数ファイルは 200 で reason:multi-file', async () => {
    const contentId = await createMangaContent([
      { fileIndex: 0, fileName: '1.cbz', length: 3 },
      { fileIndex: 1, fileName: '2.cbz', length: 3 }
    ]);

    const res = await request(app).get(`/api/contents/${contentId}/comic-info/preview`);

    expect(res.status).toBe(200);
    expect(res.body.xml).toBeNull();
    expect(res.body.reason).toBe('multi-file');
  });

  it('NaN な id は 400', async () => {
    const res = await request(app).get('/api/contents/abc/comic-info/preview');
    expect(res.status).toBe(400);
  });

  it('存在しない id は 404', async () => {
    const res = await request(app).get('/api/contents/999999/comic-info/preview');
    expect(res.status).toBe(404);
  });
});

// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { ZipArchive } from 'archiver';
import { createDb } from '../../helpers/prismaClient';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsComicInfoRouter } from './comicInfo';
import { resetComicInfoCacheForTest } from '../../helpers/comicInfo/comicInfoReader';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test53.db');
const db = createDb(`file:${testDbPath}`);

let app: express.Application;
let dataDir: string;
let contentId: number;

const CONTENT_REL_PATH = 'contents/test-comic';

const XML_3PAGES = `<?xml version="1.0" encoding="utf-8"?>
<ComicInfo>
  <Manga>YesAndRightToLeft</Manga>
  <PageCount>3</PageCount>
  <Pages>
    <Page Image="0" Type="FrontCover" />
    <Page Image="1" DoublePage="true" Bookmark="第1話" />
    <Page Image="2" />
  </Pages>
</ComicInfo>`;

async function buildCbz(destPath: string, entries: { name: string; buffer: Buffer }[]) {
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    const archive = new ZipArchive({ zlib: { level: 0 } });
    out.on('close', () => resolve());
    archive.on('error', reject);
    archive.pipe(out);
    for (const e of entries) archive.append(e.buffer, { name: e.name });
    archive.finalize();
  });
}

/** dataDir 配下にコンテンツ用の cbz を配置する */
async function placeCbz(xml: string | null, imageCount: number) {
  const dir = path.join(dataDir, CONTENT_REL_PATH);
  fs.mkdirSync(dir, { recursive: true });
  const entries = Array.from({ length: imageCount }, (_, i) => ({
    name: `${String(i + 1).padStart(3, '0')}.jpg`,
    buffer: Buffer.from(`image-${i}`)
  }));
  if (xml !== null) entries.unshift({ name: 'ComicInfo.xml', buffer: Buffer.from(xml, 'utf8') });
  await buildCbz(path.join(dir, '1.cbz'), entries);
}

beforeEach(async () => {
  resetComicInfoCacheForTest();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-comicinfo-route-'));

  await ensureTestUser(db);
  await db.contentFile.deleteMany();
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
      path: CONTENT_REL_PATH,
      contentFiles: { create: [{ fileIndex: 0, fileName: '1.cbz', length: 3 }] }
    }
  });
  contentId = content.id;

  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsComicInfoRouter(db, dataDir));
  app.use(errorHandler);
});

afterEach(async () => {
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('GET /api/contents/:id/comic-info', () => {
  it('ComicInfo 入り cbz → 1-based のページ情報と目次を返す', async () => {
    await placeCbz(XML_3PAGES, 3);

    const res = await request(app).get(`/api/contents/${contentId}/comic-info`);

    expect(res.status).toBe(200);
    expect(res.body.reason).toBeNull();
    expect(res.body.comicInfo.direction).toBe('rtl');
    expect(res.body.comicInfo.pages).toEqual([
      { page: 1, type: 'FrontCover', doublePage: false },
      { page: 2, type: null, doublePage: true },
      { page: 3, type: null, doublePage: false }
    ]);
    expect(res.body.comicInfo.toc).toEqual([{ page: 2, title: '第1話' }]);
  });

  it('ComicInfo が無ければ comicInfo: null と reason を返す', async () => {
    await placeCbz(null, 3);

    const res = await request(app).get(`/api/contents/${contentId}/comic-info`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ comicInfo: null, reason: 'not-found' });
  });

  it('ページ数が食い違えば comicInfo: null と page-count-mismatch を返す', async () => {
    // cbz は 5 枚だが ComicInfo は 3 ページ分
    await placeCbz(XML_3PAGES, 5);
    await db.contentFile.updateMany({ where: { contentId }, data: { length: 5 } });

    const res = await request(app).get(`/api/contents/${contentId}/comic-info`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ comicInfo: null, reason: 'page-count-mismatch' });
  });

  it('manga / cg 以外は unsupported を返す', async () => {
    await db.contentType.upsert({
      where: { id: 'video' },
      create: { id: 'video', name: '動画' },
      update: {}
    });
    const video = await db.content.create({
      data: { title: '動画', contentTypeId: 'video', path: CONTENT_REL_PATH }
    });

    const res = await request(app).get(`/api/contents/${video.id}/comic-info`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ comicInfo: null, reason: 'unsupported' });
  });

  // PDF を zip として開こうとして失敗するだけなので、手前で弾く
  it('PDF バックのコンテンツは zip を開かずに unsupported を返す', async () => {
    const pdf = await db.content.create({
      data: {
        title: 'PDF 漫画',
        contentTypeId: 'manga',
        path: CONTENT_REL_PATH,
        contentFiles: { create: [{ fileIndex: 0, fileName: 'book.pdf', length: 12 }] }
      }
    });

    const res = await request(app).get(`/api/contents/${pdf.id}/comic-info`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ comicInfo: null, reason: 'unsupported' });
  });

  it('path が未設定なら unsupported を返す', async () => {
    const noPath = await db.content.create({
      data: { title: 'パス無し', contentTypeId: 'manga' }
    });

    const res = await request(app).get(`/api/contents/${noPath.id}/comic-info`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ comicInfo: null, reason: 'unsupported' });
  });

  it('id が NaN → 400', async () => {
    const res = await request(app).get('/api/contents/abc/comic-info');
    expect(res.status).toBe(400);
  });

  it('存在しない id → 404', async () => {
    const res = await request(app).get('/api/contents/99999/comic-info');
    expect(res.status).toBe(404);
  });
});

// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs/promises';
import { createWriteStream } from 'fs';
import os from 'os';
import path from 'path';
import { once } from 'events';
import { createDb } from '../../helpers/prismaClient';
import { createContentsRouter } from '../contents';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { writeStoreZip } from '../../helpers/download/storeZip';
import { parseContentDispositionFilename } from '../../../src/utils/contentDisposition';

// content を deleteMany するため専用 numbered DB を使う（download.test.ts とも分ける）
const testDbPath = path.resolve(__dirname, '../../../prisma/test52.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let auth = stubAuth();

const app = express();
app.use(express.json());
app.use((req, res, next) => auth(req, res, next));
app.use('/api', (req, res, next) => createContentsRouter(db, dataDir)(req, res, next));
app.use(errorHandler);

let contentId: number;

/** 実体のある cbz を作品ディレクトリに作る */
async function writeCbz(dir: string, files: { name: string; body: string }[]): Promise<void> {
  const srcDir = path.join(dataDir, 'src');
  await fs.mkdir(srcDir, { recursive: true });
  await fs.mkdir(dir, { recursive: true });
  const entries = [];
  for (const f of files) {
    const absolutePath = path.join(srcDir, f.name);
    await fs.writeFile(absolutePath, f.body, 'utf8');
    entries.push({ name: f.name, absolutePath, size: Buffer.byteLength(f.body) });
  }
  const stream = createWriteStream(path.join(dir, 'content.cbz'));
  await writeStoreZip(stream, entries);
  stream.end();
  await once(stream, 'close');
}

beforeAll(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-dl-entry-'));
});

afterAll(async () => {
  await fs.rm(dataDir, { recursive: true, force: true });
});

beforeEach(async () => {
  auth = stubAuth();
  await ensureTestUser(db);
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  const publisher = await db.publisher.upsert({
    where: { name: 'サークル名' },
    create: { name: 'サークル名' },
    update: {}
  });
  const content = await db.content.create({
    data: { title: '作品タイトル', contentTypeId: 'manga' }
  });
  contentId = content.id;
  const relative = `contents/purchase/9/${contentId}`;
  await writeCbz(path.join(dataDir, relative), [
    { name: 'page001.jpg', body: 'ONE' },
    { name: 'page002.jpg', body: 'TWO' }
  ]);
  await db.content.update({ where: { id: contentId }, data: { path: relative } });
  await db.contentFile.create({
    data: { contentId, fileIndex: 0, fileName: 'content.cbz' }
  });
  await db.contentPurchase.create({ data: { contentId, publisherId: publisher.id } });
});

afterEach(async () => {
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
});

describe('GET /api/contents/:id/download/entry', () => {
  it('cbz 内の1エントリだけを返す', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/download/entry`)
      .query({ fileIndex: 0, name: 'page002.jpg' })
      .responseType('blob');

    expect(res.status).toBe(200);
    expect((res.body as Buffer).toString('utf8')).toBe('TWO');
  });

  it('作品名を前に付けたファイル名で返す', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/download/entry`)
      .query({ fileIndex: 0, name: 'page001.jpg' });

    expect(parseContentDispositionFilename(res.headers['content-disposition'])).toBe(
      '[サークル名] 作品タイトル - page001.jpg'
    );
  });

  it('エントリの拡張子に応じた Content-Type を返す', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/download/entry`)
      .query({ fileIndex: 0, name: 'page001.jpg' });

    expect(res.headers['content-type']).toContain('image/jpeg');
  });

  it('HEAD は本体を返さずヘッダだけ返す', async () => {
    const res = await request(app)
      .head(`/api/contents/${contentId}/download/entry`)
      .query({ fileIndex: 0, name: 'page001.jpg' });

    expect(res.status).toBe(200);
    expect(res.headers['content-length']).toBe('3');
    expect(res.body).toEqual({});
  });

  it('存在しないエントリ名は 404 にする', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/download/entry`)
      .query({ fileIndex: 0, name: 'missing.jpg' });

    expect(res.status).toBe(404);
  });

  it('パス区切り入りの名前はベース名として扱う', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/download/entry`)
      .query({ fileIndex: 0, name: '../../page001.jpg' })
      .responseType('blob');

    expect(res.status).toBe(200);
    expect((res.body as Buffer).toString('utf8')).toBe('ONE');
    expect(parseContentDispositionFilename(res.headers['content-disposition'])).toBe(
      '[サークル名] 作品タイトル - page001.jpg'
    );
  });

  it('name が無ければ 400 にする', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/download/entry`)
      .query({ fileIndex: 0 });

    expect(res.status).toBe(400);
  });

  it('アーカイブでないファイルを指したら 404 にする', async () => {
    await db.contentFile.create({
      data: { contentId, fileIndex: 1, fileName: 'cover.jpg' }
    });

    const res = await request(app)
      .get(`/api/contents/${contentId}/download/entry`)
      .query({ fileIndex: 1, name: 'page001.jpg' });

    expect(res.status).toBe(404);
  });

  it('ゴミ箱の作品は 404 にする', async () => {
    await db.content.update({ where: { id: contentId }, data: { deletedAt: new Date() } });

    const res = await request(app)
      .get(`/api/contents/${contentId}/download/entry`)
      .query({ fileIndex: 0, name: 'page001.jpg' });

    expect(res.status).toBe(404);
  });

  it('視聴制限で見えない作品は 404 にする', async () => {
    await db.maturityRating.upsert({
      where: { id: 'r18' },
      create: { id: 'r18', name: 'R18' },
      update: {}
    });
    await db.content.update({ where: { id: contentId }, data: { maturityRatingId: 'r18' } });
    auth = stubAuth({ role: 'user', allowedMaturityIds: [], allowUnrated: true });

    const res = await request(app)
      .get(`/api/contents/${contentId}/download/entry`)
      .query({ fileIndex: 0, name: 'page001.jpg' });

    expect(res.status).toBe(404);
  });
});

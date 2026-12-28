// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createMediaRouter } from './media';
import { errorHandler } from '../middleware/errorHandler';

const testDbPath = path.resolve(__dirname, '../../prisma/test24.db');
const db = createDb(`file:${testDbPath}`);

let tmpDataDir: string;
let contentId: number;

beforeAll(async () => {
  tmpDataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-media-test-'));

  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });

  const content = await db.content.create({
    data: { title: 'サムネテスト', contentTypeId: 'manga', path: 'contents/test' }
  });
  contentId = content.id;

  // buildContentPath は Content.path があればそれを使う → <dataDir>/contents/test
  // サムネイルは .meta/ サブフォルダに保存される
  const contentDir = path.join(tmpDataDir, 'contents', 'test');
  const metaDir = path.join(contentDir, '.meta');
  await fs.promises.mkdir(metaDir, { recursive: true });
  await fs.promises.writeFile(path.join(metaDir, 'thumbnail.webp'), Buffer.from('fake-thumb'));
});

afterAll(async () => {
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.$disconnect();
  await fs.promises.rm(tmpDataDir, { recursive: true, force: true });
});

const makeApp = () => {
  const app = express();
  app.use('/api', createMediaRouter(db, tmpDataDir));
  app.use(errorHandler);
  return app;
};

describe('GET /api/media/:id/thumbnail', () => {
  it('200 を返し Cache-Control: no-cache ヘッダを持つ', async () => {
    const res = await request(makeApp()).get(`/api/media/${contentId}/thumbnail`);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toMatch(/no-cache/);
  });

  it('レガシー thumbnail.jpg のみ（.webp なし）の content でも 200 で配信される', async () => {
    const legacy = await db.content.create({
      data: { title: 'レガシーサムネ', contentTypeId: 'manga', path: 'contents/legacy' }
    });
    const metaDir = path.join(tmpDataDir, 'contents', 'legacy', '.meta');
    await fs.promises.mkdir(metaDir, { recursive: true });
    await fs.promises.writeFile(path.join(metaDir, 'thumbnail.jpg'), Buffer.from('fake-jpg'));

    const res = await request(makeApp()).get(`/api/media/${legacy.id}/thumbnail`);
    await db.content.delete({ where: { id: legacy.id } });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/jpeg/);
    expect(res.body.toString()).toBe('fake-jpg');
  });

  it('サムネファイルが存在しない content（DB にある・ファイル未作成）は 404', async () => {
    // DB に存在するが thumbnail.webp を持たない content を作成
    const noThumb = await db.content.create({
      data: { title: 'サムネなし', contentTypeId: 'manga', path: 'contents/no-thumb' }
    });
    const res = await request(makeApp()).get(`/api/media/${noThumb.id}/thumbnail`);
    await db.content.delete({ where: { id: noThumb.id } });
    expect(res.status).toBe(404);
  });
});

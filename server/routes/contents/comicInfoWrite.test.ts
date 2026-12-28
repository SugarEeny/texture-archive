// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { ZipArchive } from 'archiver';
import { createTestDb } from '../../test/createTestApp';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { createContentsComicInfoWriteRouter } from './comicInfoWrite';
import { resetComicInfoCacheForTest } from '../../helpers/comicInfo/comicInfoReader';
import { _lockForTest, _unlockForTest } from '../../helpers/comicInfo/applyComicInfoWrite';

const db = createTestDb('test154.db');
const CONTENT_REL_PATH = 'contents/test-comic';

let app: express.Application;
let dataDir: string;
let contentId: number;

async function buildCbz(
  destPath: string,
  entries: { name: string; buffer: Buffer }[]
): Promise<void> {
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

/** dataDir 配下にコンテンツ用の cbz を配置し、その絶対パスを返す */
async function placeCbz(imageCount: number, xml: string | null = null): Promise<string> {
  const dir = path.join(dataDir, CONTENT_REL_PATH);
  fs.mkdirSync(dir, { recursive: true });
  const entries = Array.from({ length: imageCount }, (_, i) => ({
    name: `${String(i + 1).padStart(3, '0')}.jpg`,
    buffer: Buffer.from(`image-${i}`)
  }));
  if (xml !== null) entries.unshift({ name: 'ComicInfo.xml', buffer: Buffer.from(xml, 'utf8') });
  const cbzPath = path.join(dir, '1.cbz');
  await buildCbz(cbzPath, entries);
  return cbzPath;
}

type ContentFileInput = { fileIndex: number; fileName: string | null; length: number | null };

async function createMangaContent(files?: ContentFileInput[]) {
  const content = await db.content.create({
    data: {
      title: 'テスト漫画',
      contentTypeId: 'manga',
      path: CONTENT_REL_PATH,
      contentFiles: { create: files ?? [{ fileIndex: 0, fileName: '1.cbz', length: 3 }] }
    }
  });
  return content.id;
}

beforeEach(async () => {
  resetComicInfoCacheForTest();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-comicinfo-write-route-'));

  await ensureTestUser(db);
  await db.contentPageAttribute.deleteMany();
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
  app.use('/api', createContentsComicInfoWriteRouter(db, dataDir));
  app.use(errorHandler);

  contentId = await createMangaContent();
});

afterEach(async () => {
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('PUT /api/contents/:id/comic-info', () => {
  it('written は 200 で応答の形を返す', async () => {
    await placeCbz(3);

    const res = await request(app).put(`/api/contents/${contentId}/comic-info`).send({});

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('written');
    expect(res.body.writtenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(new Date(res.body.writtenAt).toString()).not.toBe('Invalid Date');
    expect(typeof res.body.fileSize).toBe('number');
    expect(res.body.existingBefore).toBe('none');
  });

  it('overwriteForeign を渡さなくても body 無しで動く', async () => {
    await placeCbz(3);
    const res = await request(app).put(`/api/contents/${contentId}/comic-info`);
    expect(res.status).toBe(200);
  });

  it('既存の ComicInfo.xml が他ツール製なら skipped-foreign を 200 で返す', async () => {
    const foreignXml = `<ComicInfo><PageCount>3</PageCount><Pages><Page Image="0"/><Page Image="1"/><Page Image="2"/></Pages><Notes>ComicRack で編集</Notes></ComicInfo>`;
    await placeCbz(3, foreignXml);

    const res = await request(app).put(`/api/contents/${contentId}/comic-info`).send({});

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'skipped-foreign' });
  });

  it('対象外の種別（video）は 400', async () => {
    const video = await db.content.create({
      data: {
        title: '動画',
        contentTypeId: 'video',
        path: CONTENT_REL_PATH,
        contentFiles: { create: [{ fileIndex: 0, fileName: '1.mp4', length: 1 }] }
      }
    });

    const res = await request(app).put(`/api/contents/${video.id}/comic-info`).send({});
    expect(res.status).toBe(400);
  });

  it('複数ファイルは 400', async () => {
    const multi = await createMangaContent([
      { fileIndex: 0, fileName: '1.cbz', length: 3 },
      { fileIndex: 1, fileName: '2.cbz', length: 3 }
    ]);

    const res = await request(app).put(`/api/contents/${multi}/comic-info`).send({});
    expect(res.status).toBe(400);
  });

  it('0 ページは 400', async () => {
    const noPages = await createMangaContent([{ fileIndex: 0, fileName: '1.cbz', length: 0 }]);
    const res = await request(app).put(`/api/contents/${noPages}/comic-info`).send({});
    expect(res.status).toBe(400);
  });

  it('DB のページ数と実体の画像枚数が違えば 400', async () => {
    await placeCbz(5); // DB 側（ContentFile.length）は 3 ページ扱い
    const res = await request(app).put(`/api/contents/${contentId}/comic-info`).send({});
    expect(res.status).toBe(400);
  });

  it('存在しない id は 404', async () => {
    const res = await request(app).put('/api/contents/999999/comic-info').send({});
    expect(res.status).toBe(404);
  });

  it('NaN な id は 400', async () => {
    const res = await request(app).put('/api/contents/abc/comic-info').send({});
    expect(res.status).toBe(400);
  });

  it('.staging に処理中のファイルがあれば 409', async () => {
    await placeCbz(3);
    const stagingDir = path.join(dataDir, '.staging', String(contentId));
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'part'), 'x');

    const res = await request(app).put(`/api/contents/${contentId}/comic-info`).send({});
    expect(res.status).toBe(409);
  });

  it('ロック中は 409（状態を直接作って確認する）', async () => {
    await placeCbz(3);
    _lockForTest(contentId);
    try {
      const res = await request(app).put(`/api/contents/${contentId}/comic-info`).send({});
      expect(res.status).toBe(409);
    } finally {
      _unlockForTest(contentId);
    }
  });

  it('書き込み失敗（ディレクトリ読取専用）は 500 で本文に message を含む', async () => {
    const cbzPath = await placeCbz(3);
    const dir = path.dirname(cbzPath);
    fs.chmodSync(dir, 0o555);
    try {
      const res = await request(app).put(`/api/contents/${contentId}/comic-info`).send({});
      expect(res.status).toBe(500);
      expect(res.body.error).toContain('元の cbz は変更されていません');
    } finally {
      fs.chmodSync(dir, 0o755);
    }
  });

  it('zod 不一致（未知のフィールド）は 400', async () => {
    await placeCbz(3);
    const res = await request(app)
      .put(`/api/contents/${contentId}/comic-info`)
      .send({ overwriteForeign: 'yes' });
    expect(res.status).toBe(400);
  });

  it('zod 不一致（strict のため未知のキーは拒否）は 400', async () => {
    await placeCbz(3);
    const res = await request(app)
      .put(`/api/contents/${contentId}/comic-info`)
      .send({ unknownField: true });
    expect(res.status).toBe(400);
  });
});

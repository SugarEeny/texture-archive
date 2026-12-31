// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { ZipArchive } from 'archiver';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsPageRouter } from './page';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { buildPsdBuffer } from '../../test/fixtures/psdFixtures';
import {
  buildClipFile,
  buildClipChunk,
  buildCanvasPreviewSqlite
} from '../../test/fixtures/clipFixtures';
import { resetRenderedImageStoreForTest } from '../../helpers/renderedImage/renderedImageStore';

const testDbPath = path.resolve(__dirname, '../../../prisma/test30.db');
const db = createDb(`file:${testDbPath}`);

let app: express.Application;
let tmpDir: string;

const makePng = (r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: 10, height: 10, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();

// 長辺 > 2048 の大きな PNG（スキップ判定のテスト用）
const makeLargePng = (): Promise<Buffer> =>
  sharp({
    create: { width: 3000, height: 2000, channels: 3, background: { r: 128, g: 64, b: 32 } }
  })
    .png()
    .toBuffer();

const makeJpeg = (r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: 10, height: 10, channels: 3, background: { r, g, b } } })
    .jpeg()
    .toBuffer();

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
    for (const e of entries) {
      archive.append(e.buffer, { name: e.name });
    }
    archive.finalize();
  });
}

async function setupMangaContent(pageBuffers: Buffer[]): Promise<number> {
  const cbzPath = path.join(tmpDir, 'test.cbz');
  await buildCbz(
    cbzPath,
    pageBuffers.map((buf, i) => ({ name: `${i + 1}.png`, buffer: buf }))
  );
  const content = await db.content.create({
    data: {
      title: 'テスト漫画',
      contentTypeId: 'manga',
      path: tmpDir,
      contentFiles: {
        create: [{ fileIndex: 0, fileName: 'test.cbz', length: pageBuffers.length }]
      }
    }
  });
  return content.id;
}

// .clip 実体は「1 行の CanvasPreview を持つ SQLite」を CHNKSQLi 本体として埋め込むだけ
// （clipPreview.test.ts と同型の最小フィクスチャ）
async function makeClipBuffer(width: number, height: number, r: number): Promise<Buffer> {
  const png = await sharp({
    create: { width, height, channels: 3, background: { r, g: 0, b: 0 } }
  })
    .png()
    .toBuffer();
  const sqlite = buildCanvasPreviewSqlite([
    { pwId: 1, imageData: png, imageWidth: width, imageHeight: height }
  ]);
  return buildClipFile({ chunks: [buildClipChunk('SQLi', sqlite)] });
}

async function setupImageContent(entries: { fileName: string; buffer: Buffer }[]): Promise<number> {
  for (const e of entries) {
    fs.writeFileSync(path.join(tmpDir, e.fileName), e.buffer);
  }
  const content = await db.content.create({
    data: {
      title: 'テスト画像',
      contentTypeId: 'image',
      path: tmpDir,
      contentFiles: {
        create: entries.map((e, i) => ({ fileIndex: i, fileName: e.fileName, length: null }))
      }
    }
  });
  return content.id;
}

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  resetRenderedImageStoreForTest();
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-page-route-test-'));

  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();

  for (const id of ['manga', 'cg', 'image', 'video']) {
    await db.contentType.upsert({
      where: { id },
      create: { id, name: id },
      update: {}
    });
  }

  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsPageRouter(db, tmpDir));
  app.use(errorHandler);
});

afterEach(async () => {
  // ルートは応答の後に縮小画像の控えを裏で書く。消している最中に重なると ENOTEMPTY になるので、やり直す
  await fs.promises.rm(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
});

describe('GET /api/contents/:id/page/:n', () => {
  it('manga cbz: page 1 → 200 + image/png + body 一致', async () => {
    const [b1, b2, b3] = await Promise.all([
      makePng(255, 0, 0),
      makePng(0, 255, 0),
      makePng(0, 0, 255)
    ]);
    const id = await setupMangaContent([b1, b2, b3]);

    const res = await request(app)
      .get(`/api/contents/${id}/page/1`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/png/);
    expect(Buffer.compare(res.body as unknown as Buffer, b1)).toBe(0);
  });

  it('manga cbz: page 2 → 2 枚目 buffer', async () => {
    const [b1, b2] = await Promise.all([makePng(10, 0, 0), makePng(20, 0, 0)]);
    const id = await setupMangaContent([b1, b2]);

    const res = await request(app)
      .get(`/api/contents/${id}/page/2`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(Buffer.compare(res.body as unknown as Buffer, b2)).toBe(0);
  });

  it('manga cbz: 範囲外 page 999 → 404', async () => {
    const buf = await makePng(0, 0, 0);
    const id = await setupMangaContent([buf]);

    const res = await request(app).get(`/api/contents/${id}/page/999`);
    expect(res.status).toBe(404);
  });

  it('image: page 2 → 2 番目の ContentFile の中身を返す', async () => {
    const [b1, b2] = await Promise.all([makePng(1, 0, 0), makePng(2, 0, 0)]);
    const id = await setupImageContent([
      { fileName: '01.png', buffer: b1 },
      { fileName: '02.png', buffer: b2 }
    ]);

    const res = await request(app)
      .get(`/api/contents/${id}/page/2`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/png/);
    const expected = fs.readFileSync(path.join(tmpDir, '02.png'));
    expect(Buffer.compare(res.body as unknown as Buffer, expected)).toBe(0);
  });

  it('image (.jpg): Content-Type = image/jpeg', async () => {
    const buf = await makeJpeg(100, 100, 100);
    const id = await setupImageContent([{ fileName: 'page.jpg', buffer: buf }]);

    const res = await request(app).get(`/api/contents/${id}/page/1`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/jpeg/);
  });

  it('存在しない id (99999) → 404 + error メッセージ', async () => {
    const res = await request(app).get('/api/contents/99999/page/1');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Content not found');
  });

  it('deletedAt セット → 404', async () => {
    const buf = await makePng(0, 0, 0);
    const id = await setupMangaContent([buf]);
    await db.content.update({ where: { id }, data: { deletedAt: new Date() } });

    const res = await request(app).get(`/api/contents/${id}/page/1`);
    expect(res.status).toBe(404);
  });

  it('NaN id → 400 + "Invalid id"', async () => {
    const res = await request(app).get('/api/contents/abc/page/1');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid id');
  });

  it('page=0 → 400', async () => {
    const buf = await makePng(0, 0, 0);
    const id = await setupMangaContent([buf]);
    const res = await request(app).get(`/api/contents/${id}/page/0`);
    expect(res.status).toBe(400);
  });

  it('page=NaN → 400', async () => {
    const buf = await makePng(0, 0, 0);
    const id = await setupMangaContent([buf]);
    const res = await request(app).get(`/api/contents/${id}/page/abc`);
    expect(res.status).toBe(400);
  });

  it('video コンテンツ → 400 + "Unsupported content type for viewer"', async () => {
    const content = await db.content.create({
      data: { title: '動画', contentTypeId: 'video' }
    });
    const res = await request(app).get(`/api/contents/${content.id}/page/1`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Unsupported content type for viewer');
  });

  it('ETag が付与され、If-None-Match 一致で 304、Cache-Control も確認', async () => {
    const buf = await makePng(50, 50, 50);
    const id = await setupMangaContent([buf]);

    const res1 = await request(app).get(`/api/contents/${id}/page/1`);
    expect(res1.status).toBe(200);
    const etag = res1.headers['etag'];
    expect(etag).toBeDefined();
    expect(res1.headers['cache-control']).toBe('private, no-cache');

    const res2 = await request(app).get(`/api/contents/${id}/page/1`).set('If-None-Match', etag);
    expect(res2.status).toBe(304);
  });

  // 画質モード
  it('?q=light + 長辺 > 2048 → 200 + image/webp（変換あり）', async () => {
    const buf = await makeLargePng();
    const id = await setupMangaContent([buf]);
    const res = await request(app).get(`/api/contents/${id}/page/1?q=light`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/webp/);
  });

  it('?q=light + 長辺 ≤ 2048 → 200 + 元 MIME（スキップ）、キャッシュファイルなし', async () => {
    const buf = await makePng(100, 100, 100); // 10×10、明らかに ≤ 2048
    const id = await setupMangaContent([buf]);
    const res = await request(app).get(`/api/contents/${id}/page/1?q=light`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/png/);
    // キャッシュファイルが生成されていない
    const cacheDir = path.join(tmpDir, '.cache', 'page', String(id));
    expect(fs.existsSync(path.join(cacheDir, '1-light.webp'))).toBe(false);
  });

  it('?q=light + 長辺 > 2048 の動く GIF → 縮めず原寸の GIF を返す（静止画にしない）', async () => {
    const frame = (r: number) =>
      sharp({ create: { width: 3000, height: 100, channels: 3, background: { r, g: 0, b: 0 } } })
        .png()
        .toBuffer();
    const gif = await sharp(await Promise.all([frame(255), frame(0)]), {
      join: { animated: true }
    })
      .gif()
      .toBuffer();
    const cbzPath = path.join(tmpDir, 'anim.cbz');
    await buildCbz(cbzPath, [{ name: '1.gif', buffer: gif }]);
    const { id } = await db.content.create({
      data: {
        title: '動く GIF',
        contentTypeId: 'manga',
        path: tmpDir,
        contentFiles: { create: [{ fileIndex: 0, fileName: 'anim.cbz', length: 1 }] }
      }
    });
    const res = await request(app)
      .get(`/api/contents/${id}/page/1?q=light`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/gif/);
    expect(Buffer.compare(res.body as Buffer, gif)).toBe(0);
  });

  it('?q=light 2 回目（変換あり）→ キャッシュ HIT で同一 ETag・304', async () => {
    const buf = await makeLargePng();
    const id = await setupMangaContent([buf]);
    const res1 = await request(app).get(`/api/contents/${id}/page/1?q=light`);
    const etag = res1.headers['etag'];
    const res2 = await request(app)
      .get(`/api/contents/${id}/page/1?q=light`)
      .set('If-None-Match', etag);
    expect(res2.status).toBe(304);
  });

  it('?q=original → 200 + 元 MIME', async () => {
    const buf = await makePng(100, 100, 100);
    const id = await setupMangaContent([buf]);
    const res = await request(app).get(`/api/contents/${id}/page/1?q=original`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/png/);
  });

  it('?q= 省略 → 200 + 元 MIME（original フォールバック）', async () => {
    const buf = await makePng(100, 100, 100);
    const id = await setupMangaContent([buf]);
    const res = await request(app).get(`/api/contents/${id}/page/1`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/png/);
  });

  it('?q=invalid → 200 + 元 MIME（original にフォールバック）', async () => {
    const buf = await makePng(100, 100, 100);
    const id = await setupMangaContent([buf]);
    const res = await request(app).get(`/api/contents/${id}/page/1?q=invalid`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/png/);
  });

  it('ETag は q を含み、light と original の ETag は異なる', async () => {
    const buf = await makePng(100, 100, 100);
    const id = await setupMangaContent([buf]);
    const resLight = await request(app).get(`/api/contents/${id}/page/1?q=light`);
    const resOrig = await request(app).get(`/api/contents/${id}/page/1`);
    expect(resLight.headers['etag']).not.toBe(resOrig.headers['etag']);
  });

  // psd / clip（描画マスタ経由のページ配信・手順8）
  describe('psd / clip（描画マスタ経由）', () => {
    it('psd: ?q=light → 200', async () => {
      const psd = buildPsdBuffer({ width: 3000, height: 10 }); // 長辺 > 2048 で変換ありパスも通す
      const id = await setupImageContent([{ fileName: 'page1.psd', buffer: psd }]);
      const res = await request(app).get(`/api/contents/${id}/page/1?q=light`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/webp/);
    });

    it('psd: ?q=thumb → 200', async () => {
      const psd = buildPsdBuffer({ width: 10, height: 10 });
      const id = await setupImageContent([{ fileName: 'page1.psd', buffer: psd }]);
      const res = await request(app).get(`/api/contents/${id}/page/1?q=thumb`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/webp/);
    });

    it('psd: ?q=original → 200 + image/webp（描画マスタそのもの）', async () => {
      const psd = buildPsdBuffer({ width: 10, height: 10 });
      const id = await setupImageContent([{ fileName: 'page1.psd', buffer: psd }]);
      const res = await request(app).get(`/api/contents/${id}/page/1?q=original`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/webp/);
    });

    it('clip: ?q=original → 200 + image/png（プレビューをそのまま返す）', async () => {
      const clip = await makeClipBuffer(10, 10, 200);
      const id = await setupImageContent([{ fileName: 'page1.clip', buffer: clip }]);
      const res = await request(app).get(`/api/contents/${id}/page/1?q=original`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/png/);
    });

    it('clip: ?q=light → 200', async () => {
      const clip = await makeClipBuffer(10, 10, 200);
      const id = await setupImageContent([{ fileName: 'page1.clip', buffer: clip }]);
      const res = await request(app).get(`/api/contents/${id}/page/1?q=light`);
      expect(res.status).toBe(200);
    });

    it('壊れた psd は 422 + 日本語エラーメッセージ', async () => {
      const brokenPsd = Buffer.from('NOT-A-VALID-PSD-FILE-AT-ALL-1234567890');
      const id = await setupImageContent([{ fileName: 'page1.psd', buffer: brokenPsd }]);
      const res = await request(app).get(`/api/contents/${id}/page/1?q=original`);
      expect(res.status).toBe(422);
      expect(res.body.error).toMatch(/表示できません/);
    });

    it('壊れた psd の ?q=light も 422', async () => {
      const brokenPsd = Buffer.from('NOT-A-VALID-PSD-FILE-AT-ALL-1234567890');
      const id = await setupImageContent([{ fileName: 'page1.psd', buffer: brokenPsd }]);
      const res = await request(app).get(`/api/contents/${id}/page/1?q=light`);
      expect(res.status).toBe(422);
    });

    it('.meta/rendered を消しても作り直して 200 が続く', async () => {
      const psd = buildPsdBuffer({ width: 10, height: 10 });
      const id = await setupImageContent([{ fileName: 'page1.psd', buffer: psd }]);

      const res1 = await request(app).get(`/api/contents/${id}/page/1?q=original`);
      expect(res1.status).toBe(200);

      const renderedDir = path.join(tmpDir, '.meta', 'rendered');
      expect(fs.existsSync(renderedDir)).toBe(true);
      fs.rmSync(renderedDir, { recursive: true, force: true });

      const res2 = await request(app).get(`/api/contents/${id}/page/1?q=original`);
      expect(res2.status).toBe(200);
      expect(res2.headers['content-type']).toMatch(/image\/webp/);
      expect(fs.existsSync(renderedDir)).toBe(true);
    });
  });
});

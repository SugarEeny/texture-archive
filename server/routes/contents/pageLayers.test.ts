// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import type { Express } from 'express';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createContentsPageLayersRouter } from './pageLayers';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentAccessGuard } from '../../middleware/accessScope';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { encodeLayerFlips } from '../../helpers/psd/layerFlips';
import { buildLayeredPsdBuffer, patchColorMode } from '../../test/fixtures/psdFixtures';
import { resetPsdLayerStoreForTest } from '../../helpers/psd/psdLayerStore';
import { resetPsdLayerModelCacheForTest } from '../../helpers/psd/psdLayerModelCache';
import { resetPsdLayerCompositeForTest } from '../../helpers/psd/psdLayerComposite';
import { resetRenderedImageStoreForTest } from '../../helpers/renderedImage/renderedImageStore';
import { resetRenderSemaphoreForTest } from '../../helpers/renderedImage/renderSemaphore';
import type { PsdPageLayersResponse } from './pageLayersDto';

// content を無条件 deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test181.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let auth = stubAuth();

function buildApp(): Express {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => auth(req, res, next));
  // server/index.ts と同じ順序（単品ガード → ルータ）
  app.use('/api/contents/:id', createContentAccessGuard(db));
  app.use('/api', (req, res, next) => createContentsPageLayersRouter(db, dataDir)(req, res, next));
  app.use(errorHandler);
  return app;
}

let app: Express;

function fillColor(width: number, height: number, [r, g, b, a]: number[]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    data[p * 4] = r;
    data[p * 4 + 1] = g;
    data[p * 4 + 2] = b;
    data[p * 4 + 3] = a;
  }
  return data;
}

async function writeContentFiles(
  contentId: number,
  files: { name: string; body: Buffer | string }[]
): Promise<string> {
  const relative = `contents/purchase/9/${contentId}`;
  const dir = path.join(dataDir, relative);
  await fs.mkdir(dir, { recursive: true });
  for (const f of files) {
    await fs.writeFile(path.join(dir, f.name), f.body);
  }
  return relative;
}

async function createImageContent(opts: {
  title: string;
  files: { name: string; body: Buffer | string }[];
  maturityRatingId?: string;
}): Promise<number> {
  const content = await db.content.create({
    data: {
      title: opts.title,
      contentTypeId: 'image',
      maturityRatingId: opts.maturityRatingId ?? null
    }
  });
  const relative = await writeContentFiles(content.id, opts.files);
  await db.content.update({ where: { id: content.id }, data: { path: relative } });
  await db.contentFile.createMany({
    data: opts.files.map((f, i) => ({ contentId: content.id, fileIndex: i, fileName: f.name }))
  });
  return content.id;
}

/** 2枚の葉（下:した／上:うえ）を持つ psd。DTO の並び順（上から順）確認用 */
function buildOrderCheckPsdBuffer(): Buffer {
  const width = 20;
  const height = 20;
  return buildLayeredPsdBuffer({
    width,
    height,
    layers: [
      { name: 'した', left: 0, top: 0, width, height },
      { name: 'うえ', left: 0, top: 0, width, height }
    ]
  });
}

/** 背景（灰色）+ 非表示の赤いオーバーレイ（左上の一部）を持つ psd。反転→赤が出るか確認用 */
function buildHiddenRedOverlayPsdBuffer(): Buffer {
  const width = 40;
  const height = 40;
  const bgColor = [120, 120, 120, 255];
  const redColor = [220, 20, 20, 255];
  return buildLayeredPsdBuffer({
    width,
    height,
    mergedRgba: fillColor(width, height, bgColor),
    layers: [
      { name: '背景', left: 0, top: 0, width, height, rgba: fillColor(width, height, bgColor) },
      {
        name: '赤いオーバーレイ',
        left: 5,
        top: 5,
        width: 10,
        height: 10,
        rgba: fillColor(10, 10, redColor),
        hidden: true
      }
    ]
  });
}

beforeAll(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-pagelayers-'));
});

afterAll(async () => {
  await fs.rm(dataDir, { recursive: true, force: true });
});

beforeEach(async () => {
  auth = stubAuth();
  app = buildApp();
  await ensureTestUser(db);
  resetPsdLayerStoreForTest();
  resetPsdLayerModelCacheForTest();
  resetPsdLayerCompositeForTest();
  resetRenderedImageStoreForTest();
  resetRenderSemaphoreForTest();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: '画像' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    create: { id: 'r18', name: 'R18' },
    update: {}
  });
});

afterEach(async () => {
  resetPsdLayerStoreForTest();
  resetPsdLayerModelCacheForTest();
  resetPsdLayerCompositeForTest();
  resetRenderedImageStoreForTest();
  resetRenderSemaphoreForTest();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
});

async function getBinary(url: string): Promise<request.Response> {
  return request(app)
    .get(url)
    .buffer(true)
    .parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
}

describe('GET /contents/:id/page/:n/layers', () => {
  it('psd ページで 200 と DTO（並びは上から順）', async () => {
    const id = await createImageContent({
      title: '並び確認',
      files: [{ name: 'order.psd', body: buildOrderCheckPsdBuffer() }]
    });

    const res = await request(app).get(`/api/contents/${id}/page/1/layers`);
    expect(res.status).toBe(200);
    const body = res.body as PsdPageLayersResponse;
    expect(body.layers.map((l) => l.name)).toEqual(['うえ', 'した']);
    expect(body.nodeCount).toBe(2);
    expect(body.thumbs.columns).toBeGreaterThan(0);
    expect(typeof body.stamp).toBe('string');
  });

  it('jpg / clip ページは psd ではないので 404', async () => {
    const id = await createImageContent({
      title: 'jpg混在',
      files: [
        { name: 'a.jpg', body: Buffer.from([0xff, 0xd8, 0xff]) },
        { name: 'b.clip', body: Buffer.from('dummy') }
      ]
    });

    const jpgRes = await request(app).get(`/api/contents/${id}/page/1/layers`);
    expect(jpgRes.status).toBe(404);
    const clipRes = await request(app).get(`/api/contents/${id}/page/2/layers`);
    expect(clipRes.status).toBe(404);
  });

  it('If-None-Match が一致すれば 304', async () => {
    const id = await createImageContent({
      title: '304確認',
      files: [{ name: 'order.psd', body: buildOrderCheckPsdBuffer() }]
    });

    const first = await request(app).get(`/api/contents/${id}/page/1/layers`);
    expect(first.status).toBe(200);
    const etag = first.headers.etag as string;
    expect(etag).toBeTruthy();

    const second = await request(app)
      .get(`/api/contents/${id}/page/1/layers`)
      .set('If-None-Match', etag);
    expect(second.status).toBe(304);
  });

  it('CMYK の psd は 422 と日本語の本文', async () => {
    const buffer = buildOrderCheckPsdBuffer();
    const patched = patchColorMode(buffer, 4);
    const id = await createImageContent({
      title: 'CMYK',
      files: [{ name: 'cmyk.psd', body: patched }]
    });

    const res = await request(app).get(`/api/contents/${id}/page/1/layers`);
    expect(res.status).toBe(422);
    expect(res.body.error).toMatch(/表示できません/);
  });

  it('視聴制限のガードが掛かる（見えないユーザーには 404）', async () => {
    const id = await createImageContent({
      title: '制限作品',
      maturityRatingId: 'r18',
      files: [{ name: 'order.psd', body: buildOrderCheckPsdBuffer() }]
    });
    auth = stubAuth({ role: 'user', allowedMaturityIds: [], allowUnrated: true });
    app = buildApp();

    const res = await request(app).get(`/api/contents/${id}/page/1/layers`);
    expect(res.status).toBe(404);
  });
});

describe('GET /contents/:id/page/:n/layers/thumbs', () => {
  it('WebP を返す', async () => {
    const id = await createImageContent({
      title: 'サムネ確認',
      files: [{ name: 'order.psd', body: buildOrderCheckPsdBuffer() }]
    });

    const res = await getBinary(`/api/contents/${id}/page/1/layers/thumbs`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/webp/);
    const buf = res.body as unknown as Buffer;
    expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
  });
});

describe('GET /contents/:id/page/:n/layers/composite', () => {
  it('不正な f / 正規形でない f / 空の f / 木に無い id はそれぞれ 400', async () => {
    const id = await createImageContent({
      title: '反転検証',
      files: [{ name: 'order.psd', body: buildOrderCheckPsdBuffer() }]
    });

    const invalid = await request(app).get(`/api/contents/${id}/page/1/layers/composite?f=***`);
    expect(invalid.status).toBe(400);

    // 正規形でない: id=0 のビットを2バイトで表現（末尾に冗長な0バイトを含む＝非正規形）
    const nonCanonical = await request(app).get(
      `/api/contents/${id}/page/1/layers/composite?f=AQA`
    );
    expect(nonCanonical.status).toBe(400);

    const empty = await request(app).get(`/api/contents/${id}/page/1/layers/composite`);
    expect(empty.status).toBe(400);

    const unknownId = encodeLayerFlips(new Set([999]));
    const unknown = await request(app).get(
      `/api/contents/${id}/page/1/layers/composite?f=${unknownId}`
    );
    expect(unknown.status).toBe(400);
  });

  it('非表示の赤いレイヤーを反転すると赤が出る（画素を検査する）', async () => {
    const id = await createImageContent({
      title: '赤反転',
      files: [{ name: 'hidden-red.psd', body: buildHiddenRedOverlayPsdBuffer() }]
    });

    const treeRes = await request(app).get(`/api/contents/${id}/page/1/layers`);
    expect(treeRes.status).toBe(200);
    const body = treeRes.body as PsdPageLayersResponse;
    const overlay = body.layers.find((l) => l.name === '赤いオーバーレイ');
    expect(overlay).toBeDefined();

    const f = encodeLayerFlips(new Set([overlay!.id]));
    const res = await getBinary(`/api/contents/${id}/page/1/layers/composite?f=${f}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/webp/);

    const sharp = (await import('sharp')).default;
    const { data, info } = await sharp(res.body as unknown as Buffer)
      .raw()
      .ensureAlpha()
      .toBuffer({ resolveWithObject: true });
    // オーバーレイの範囲内（5,5)-(15,15)）の画素は赤くなっているはず
    const x = 10;
    const y = 10;
    const i = (y * info.width + x) * 4;
    expect(data[i]).toBeGreaterThan(180); // R
    expect(data[i + 1]).toBeLessThan(80); // G
    expect(data[i + 2]).toBeLessThan(80); // B
  });
});

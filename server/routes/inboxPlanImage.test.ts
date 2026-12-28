// @vitest-environment node
/**
 * 届いたプランの画像の配信口（`GET /inbox/plans/:id/image`）の結合テスト。
 * Content-Type を拡張子から固定すること・`.inbox` がドット始まりでも配れること・
 * 保存先の外を指す値の拒否・スコープ（money:read）を固定する。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import sharp from 'sharp';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { createApiScopeGuard } from '../middleware/apiScopeGuard';
import type { ApiScope } from '../helpers/apiScopes';
import { savePlanImage } from '../helpers/inbox/plans/planImageStore';

// platform / collectedPlan を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test209.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-plan-image-'));

function buildApp(opts: { scopes?: ApiScope[]; role?: string } = {}) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role: opts.role ?? 'admin' }));
  if (opts.scopes) {
    const scopes = opts.scopes;
    app.use('/api', (req, _res, next) => {
      req.apiKey = { id: 'k1', scopes, via: 'header' };
      next();
    });
    app.use('/api', createApiScopeGuard());
  }
  app.use('/api', createInboxRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}
const app = buildApp();

let platformId = 0;

const makePng = () =>
  sharp({ create: { width: 8, height: 4, channels: 3, background: { r: 10, g: 120, b: 200 } } })
    .png()
    .toBuffer();

function binaryParser(r: NodeJS.ReadableStream, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  r.on('data', (chunk: Buffer) => chunks.push(chunk));
  r.on('end', () => cb(null, Buffer.concat(chunks)));
}
const fetchImage = (id: number | string, from = app) =>
  request(from)
    .get(`/api/inbox/plans/${id}/image`)
    .buffer(true)
    .parse(binaryParser as never);

async function addRow(over: Record<string, unknown> = {}) {
  return db.collectedPlan.create({
    data: {
      platformId,
      creatorExternalId: 'c1',
      creatorName: '作家',
      planExternalId: `p-${Math.random()}`,
      name: 'プラン',
      fee: 500,
      currency: 'JPY',
      position: 0,
      lastSeenAt: new Date(),
      ...over
    } as never
  });
}

/** 実体を受け皿に置き、画像列を立てた行を作る */
async function addRowWithImage(bytes?: Buffer) {
  const png = bytes ?? (await makePng());
  const saved = await savePlanImage(dataDir, platformId, 'c1', 'p1', { bytes: png, format: 'png' });
  const row = await addRow({
    planExternalId: 'p1',
    imagePath: saved.path,
    imageHash: saved.sha256
  });
  return { row, saved, png };
}

beforeEach(async () => {
  await db.collectedPlan.deleteMany();
  await db.platform.deleteMany();
  platformId = (await db.platform.create({ data: { name: 'テスト支援サイト' } })).id;
});

afterAll(async () => {
  await db.collectedPlan.deleteMany();
  await db.platform.deleteMany();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('GET /api/inbox/plans/:id/image', () => {
  it('200 で保存したバイト列を返し、Content-Type は拡張子から固定、nosniff と no-cache が付く', async () => {
    const { row, png } = await addRowWithImage();

    const res = await fetchImage(row.id);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('no-cache');
    // .inbox はドット始まり。dotfiles: allow が効いている証拠
    expect(Buffer.compare(res.body as Buffer, png)).toBe(0);
  });

  it('画像の無い行・存在しない id・数字でない id は 404', async () => {
    const row = await addRow();
    expect((await fetchImage(row.id)).status).toBe(404);
    expect((await fetchImage(987654)).status).toBe(404);
    expect((await fetchImage('abc')).status).toBe(404);
  });

  it('行はあるが実体が無ければ 404', async () => {
    const { row, saved } = await addRowWithImage();
    fs.rmSync(path.join(dataDir, saved.path));
    expect((await fetchImage(row.id)).status).toBe(404);
  });

  it('閉じた表に無い拡張子は octet-stream へ倒さず 404', async () => {
    const { row, saved } = await addRowWithImage();
    const odd = saved.path.replace(/\.png$/, '.bin');
    fs.renameSync(path.join(dataDir, saved.path), path.join(dataDir, odd));
    await db.collectedPlan.update({ where: { id: row.id }, data: { imagePath: odd } });
    expect((await fetchImage(row.id)).status).toBe(404);
  });

  it('dataDir の外・受け皿の外を指す値は 400（実在するファイルでも配らない）', async () => {
    fs.writeFileSync(path.join(dataDir, 'secret.png'), 'x');
    const outside = await addRow({ imagePath: '../outside.png', imageHash: 'a'.repeat(64) });
    const inside = await addRow({ imagePath: 'secret.png', imageHash: 'a'.repeat(64) });
    expect((await fetchImage(outside.id)).status).toBe(400);
    expect((await fetchImage(inside.id)).status).toBe(400);
  });
});

describe('スコープ', () => {
  it('money:read のキーは 200、inbox:write だけのキーは 403', async () => {
    const { row } = await addRowWithImage();
    expect((await fetchImage(row.id, buildApp({ scopes: ['money:read'] }))).status).toBe(200);
    expect((await fetchImage(row.id, buildApp({ scopes: ['inbox:write'] }))).status).toBe(403);
  });

  it('admin 以外の Cookie セッションは 403', async () => {
    const { row } = await addRowWithImage();
    expect((await fetchImage(row.id, buildApp({ role: 'user' }))).status).toBe(403);
  });
});

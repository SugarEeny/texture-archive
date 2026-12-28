// @vitest-environment node
/**
 * 別のサイトで持っている作品の照会（`POST /inbox/owned-elsewhere`）の結合テスト。
 * 入出力の形・権限・「何も書かない」・採録の索引の無効化を固定する。
 * content / collected / platform を deleteMany するため専用 numbered DB（test250）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { createApiScopeGuard } from '../middleware/apiScopeGuard';
import type { ApiScope } from '../helpers/apiScopes';
import { resetTitleIndexCacheForTest } from '../helpers/titleCarryover/titleIndexCache';
import {
  getOwnedCollectedIndex,
  resetOwnedCollectedIndexForTest
} from '../helpers/inbox/ownedElsewhere/ownedCollectedIndex';

const db = createTestDb('test250.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-owned-elsewhere-'));

function buildApp(scopes?: ApiScope[]) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role: 'admin' }));
  if (scopes) {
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
const post = (body: unknown, from = app) =>
  request(from)
    .post('/api/inbox/owned-elsewhere')
    .send(body as object);
const w = (over: Record<string, unknown> = {}) => ({
  platform: 'siteA',
  externalId: 'q',
  title: '魔女の旅',
  ...over
});

function keysOf(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      keysOf(v, out);
    }
  }
  return out;
}

let siteB: number;

beforeEach(async () => {
  resetTitleIndexCacheForTest();
  resetOwnedCollectedIndexForTest();
  await db.priceRecord.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'ct' },
    update: {},
    create: { id: 'ct', name: 'ct' }
  });
  await db.platform.create({ data: { name: 'siteA' } });
  siteB = (await db.platform.create({ data: { name: 'siteB' } })).id;
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /inbox/owned-elsewhere', () => {
  it('入力と同順の results を返す（同じ照会の重複も同順）', async () => {
    const c = await db.content.create({
      data: { title: '魔女の旅', contentTypeId: 'ct', platformId: siteB }
    });
    const res = await post({
      works: [w({ title: '魔女の旅' }), w({ title: '無関係な題名' }), w({ title: '魔女の旅' })]
    });
    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(3);
    expect(
      res.body.results.map(
        (r: { matches: { content: { id: number } }[] }) => r.matches[0]?.content.id
      )
    ).toEqual([c.id, undefined, c.id]);
  });

  it.each([
    ['0 件', { works: [] }],
    ['51 件', { works: Array.from({ length: 51 }, () => w()) }],
    ['知らないキー', { works: [w()], extra: 1 }],
    ['title 無し', { works: [{ platform: 'siteA', externalId: 'q' }] }]
  ])('%s は 400 で issues を返す', async (_label, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.issues)).toBe(true);
  });

  it('応答に price / currency / amount のキーが無い（購入と価格記録のある作品でも）', async () => {
    const c = await db.content.create({
      data: { title: '魔女の旅', contentTypeId: 'ct', platformId: siteB }
    });
    await db.priceRecord.create({
      data: {
        contentId: c.id,
        priceType: 'paid',
        price: 500,
        acquiredAt: new Date('2026-03-01T00:00:00Z')
      }
    });
    const res = await post({ works: [w()] });
    expect(res.body.results[0].matches[0].owned).toHaveLength(1);
    const keys = keysOf(res.body);
    for (const k of ['price', 'currency', 'amount']) expect(keys.has(k)).toBe(false);
  });

  it('inbox:read だけのキーは 200、inbox:write だけのキーは 403', async () => {
    expect((await post({ works: [w()] }, buildApp(['inbox:read']))).status).toBe(200);
    expect((await post({ works: [w()] }, buildApp(['inbox:write']))).status).toBe(403);
  });

  it('照会は何も書かない', async () => {
    await db.content.create({
      data: { title: '魔女の旅', contentTypeId: 'ct', platformId: siteB }
    });
    const snapshot = async () => [
      await db.content.findMany({ orderBy: { id: 'asc' } }),
      await db.collectedMetadata.count(),
      await db.priceRecord.count()
    ];
    const before = await snapshot();
    expect((await post({ works: [w()] })).status).toBe(200);
    expect(await snapshot()).toEqual(before);
  });
});

describe('採録の索引の無効化', () => {
  it('採録の投函の成功後は作り直され、この照会の口では無効化されない', async () => {
    await post({ works: [w()] });
    const first = await getOwnedCollectedIndex(db);

    await post({ works: [w()] });
    expect(await getOwnedCollectedIndex(db)).toBe(first);

    const res = await request(app)
      .post('/api/inbox/collected')
      .send({
        platform: 'siteA',
        externalId: 'new-1',
        url: 'https://example.com/work/new-1',
        moduleVersion: 1,
        collectedAt: '2026-10-12T01:02:03.000Z',
        missing: [],
        payload: { title: '採録した作品', creators: [], tagNames: [] }
      });
    expect(res.status).toBeLessThan(300);
    await new Promise((r) => setTimeout(r, 50));
    expect(await getOwnedCollectedIndex(db)).not.toBe(first);
  });

  it('失敗した投函（400）では無効化しない', async () => {
    await post({ works: [w()] });
    const first = await getOwnedCollectedIndex(db);
    const res = await request(app).post('/api/inbox/collected').send({ bad: true });
    expect(res.status).toBe(400);
    await new Promise((r) => setTimeout(r, 50));
    expect(await getOwnedCollectedIndex(db)).toBe(first);
  });
});

// @vitest-environment node
/**
 * プランの月額（SubscriptionPlan.fee / currency）が、money:read を持たない API キーへ
 * どの口からも出ないことの番兵。prismaClient.ts の全体 omit が効いていれば、
 * `include: { plan: true }` のような入れ子でも漏れない。新しくプランを返す口を足したら、ここへ足す。
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from './createTestApp';
import { stubAuth } from './stubAuth';
import { createContentsRouter } from '../routes/contents';
import { createCreatorsRouter } from '../routes/creators';
import { createCarryoverCandidatesRouter } from '../routes/carryoverCandidates';
import { createSubscriptionPlansRouter } from '../routes/subscriptionPlans';
import { resetTitleIndexCacheForTest } from '../helpers/titleCarryover/titleIndexCache';
import { errorHandler } from '../middleware/errorHandler';
import { API_SCOPES, type ApiScope } from '../helpers/apiScopes';

// 作品・プラン・作者を作って消すため専用 numbered DB を使う
const db = createTestDb('test196.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-plan-exposure-'));

const SENTINEL = 987654;
const TITLE = '__fee_exposure__ 番兵の作品タイトル';

const allButMoney = API_SCOPES.filter((s) => s !== 'money:read');

function buildApp(scopes?: ApiScope[]) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role: 'admin' }));
  if (scopes) {
    app.use('/api', (req, _res, next) => {
      req.apiKey = { id: 'k1', scopes, via: 'header' };
      next();
    });
  }
  app.use('/api', createContentsRouter(db, dataDir));
  app.use('/api', createCreatorsRouter(db, dataDir));
  app.use('/api', createCarryoverCandidatesRouter(db));
  app.use('/api', createSubscriptionPlansRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}

const keyWithoutMoney = buildApp(allButMoney);
const keyWithMoney = buildApp([...API_SCOPES]);
const adminSession = buildApp();

let planId = 0;
let authorId = 0;
let contentId = 0;

async function cleanup() {
  await db.content.deleteMany({ where: { title: TITLE } });
  await db.subscriptionContract.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany({ where: { name: '__fee_exposure_author__' } });
}

beforeAll(async () => {
  await cleanup();
  await db.contentType.upsert({
    where: { id: 'video' },
    update: {},
    create: { id: 'video', name: 'video' }
  });
  authorId = (await db.creator.create({ data: { name: '__fee_exposure_author__' } })).id;
  planId = (
    await db.subscriptionPlan.create({
      data: { name: 'P', tier: 1, authorId, fee: SENTINEL, currency: 'JPY' }
    })
  ).id;
  const content = await db.content.create({ data: { title: TITLE, contentTypeId: 'video' } });
  contentId = content.id;
  await db.contentSubscription.create({ data: { contentId, authorId, planId } });
  resetTitleIndexCacheForTest();
});

afterAll(async () => {
  await cleanup();
  await fs.promises.rm(dataDir, { recursive: true, force: true });
});

/** 本文に金額も fee キーも出ていないこと。ステータスが 5xx（口が壊れて空になっている）なら落とす */
function expectNoMoney(res: request.Response) {
  expect(res.status).toBeLessThan(500);
  const text = res.text;
  expect(text).not.toContain(String(SENTINEL));
  expect(text).not.toContain('"fee"');
}

describe('money:read の無いキーへ月額が出ない', () => {
  const gets = [
    '/api/subscription-plans',
    '/api/subscription-plans?includeArchived=true',
    `/api/subscription-plans?authorId=${authorId}`,
    '/api/contents',
    '/api/contents/count',
    '/api/contents/play-queue?ids=1',
    `/api/carryover-candidates?title=${encodeURIComponent(TITLE)}`
  ];
  it.each(gets)('GET %s', async (url) => {
    expectNoMoney(await request(keyWithoutMoney).get(url));
  });

  it('GET /contents/:id（プラン名は出るが月額は出ない）', async () => {
    const res = await request(keyWithoutMoney).get(`/api/contents/${contentId}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('"P"');
    expectNoMoney(res);
  });

  it('GET /contents/play-queue（作品を指定）', async () => {
    expectNoMoney(await request(keyWithoutMoney).get(`/api/contents/play-queue?ids=${contentId}`));
  });

  it('GET /creators/:id/profile と /creators', async () => {
    expectNoMoney(await request(keyWithoutMoney).get(`/api/creators/${authorId}/profile`));
    expectNoMoney(await request(keyWithoutMoney).get('/api/creators'));
  });

  it('プランの書き込み応答（POST 新規 / POST 既存 / PUT / バナー）', async () => {
    const created = await request(keyWithoutMoney)
      .post('/api/subscription-plans')
      .send({ name: 'Q', tier: 2, authorId });
    expect(created.status).toBe(201);
    expectNoMoney(created);
    const existing = await request(keyWithoutMoney)
      .post('/api/subscription-plans')
      .send({ name: 'P', tier: 1, authorId });
    expect(existing.status).toBe(200);
    expectNoMoney(existing);
    const put = await request(keyWithoutMoney)
      .put(`/api/subscription-plans/${planId}`)
      .send({ name: 'P' });
    expect(put.status).toBe(200);
    expectNoMoney(put);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    const banner = await request(keyWithoutMoney)
      .post(`/api/subscription-plans/${planId}/banner`)
      .set('Content-Type', 'image/png')
      .send(png);
    expectNoMoney(banner);
    expectNoMoney(
      await request(keyWithoutMoney).delete(`/api/subscription-plans/${planId}/banner`)
    );
    // 後続のテストのために元の金額が残っていること（番兵の前提）
    const row = await db.subscriptionPlan.findUnique({
      where: { id: planId },
      omit: { fee: false }
    });
    expect(row?.fee?.toNumber()).toBe(SENTINEL);
  });
});

describe('全体 omit（口を足し忘れても構造的に漏れない）', () => {
  it('素の取得でも入れ子の include: { plan: true } でも fee / currency が載らない', async () => {
    const direct = await db.subscriptionPlan.findUniqueOrThrow({ where: { id: planId } });
    expect(direct).not.toHaveProperty('fee');
    expect(direct).not.toHaveProperty('currency');
    const nested = await db.contentSubscription.findUniqueOrThrow({
      where: { contentId },
      include: { plan: true }
    });
    expect(JSON.stringify(nested)).not.toContain(String(SENTINEL));
  });
});

describe('見てよい人には /subscription-plans に出る', () => {
  it.each([
    ['money:read 有りのキー', keyWithMoney],
    ['admin セッション', adminSession]
  ])('%s', async (_label, app) => {
    const res = await request(app).get('/api/subscription-plans');
    const plan = res.body.find((p: { id: number }) => p.id === planId);
    expect(plan.fee).toBe(SENTINEL);
    expect(plan.currency).toBe('JPY');
  });
});

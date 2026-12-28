// @vitest-environment node
/**
 * プランの月額（fee / currency）の読み書きと、見てよい人以外へ出さないことの結合テスト。
 * 全体 omit の漏れ止めは server/test/planFeeExposure.test.ts が持つ。
 */
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { stubAuth } from '../test/stubAuth';
import { createSubscriptionPlansRouter } from './subscriptionPlans';
import { errorHandler } from '../middleware/errorHandler';
import type { ApiScope } from '../helpers/apiScopes';

// subscriptionPlan / creator を丸ごと消すため専用 numbered DB を使う
const db = createTestDb('test195.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-plan-fee-'));
afterAll(async () => {
  await fs.promises.rm(dataDir, { recursive: true, force: true });
});

function buildApp(opts: { role?: string; scopes?: ApiScope[] } = {}) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role: opts.role ?? 'admin' }));
  if (opts.scopes) {
    const scopes = opts.scopes;
    app.use('/api', (req, _res, next) => {
      req.apiKey = { id: 'k1', scopes, via: 'header' };
      next();
    });
  }
  app.use('/api', createSubscriptionPlansRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}

const admin = buildApp();
const user = buildApp({ role: 'user' });
const keyWithoutMoney = buildApp({ scopes: ['contents:read', 'contents:write'] });
const keyWithMoney = buildApp({ scopes: ['contents:read', 'money:read'] });

let authorId = 0;

async function cleanup() {
  await db.subscriptionContract.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany({ where: { name: '__fee_author__' } });
}

beforeEach(async () => {
  await cleanup();
  authorId = (await db.creator.create({ data: { name: '__fee_author__' } })).id;
});
afterEach(cleanup);

async function postPlan(app: express.Express, extra: Record<string, unknown> = {}, name = 'P') {
  return request(app)
    .post('/api/subscription-plans')
    .send({ name, tier: 1, authorId, ...extra });
}

describe('POST /subscription-plans の月額', () => {
  it('fee と currency を保存し、admin へ返す', async () => {
    const res = await postPlan(admin, { fee: 500, currency: 'jpy' });
    expect(res.status).toBe(201);
    expect(res.body.fee).toBe(500);
    expect(res.body.currency).toBe('JPY');
  });

  it('指定しなければ null で返る', async () => {
    const res = await postPlan(admin);
    expect(res.status).toBe(201);
    expect(res.body.fee).toBeNull();
    expect(res.body.currency).toBeNull();
  });

  it.each([
    ['fee だけ', { fee: 500 }],
    ['currency だけ', { currency: 'JPY' }],
    ['fee だけ null', { fee: null, currency: 'JPY' }],
    ['負数', { fee: -1, currency: 'JPY' }],
    ['小数', { fee: 1.5, currency: 'JPY' }],
    ['USD の桁あふれ', { fee: 3.555, currency: 'USD' }],
    ['文字列の fee', { fee: '500', currency: 'JPY' }],
    ['通貨が記号', { fee: 500, currency: '¥' }],
    ['通貨が2文字', { fee: 500, currency: 'JP' }]
  ])('不正な組（%s）は 400', async (_label, extra) => {
    const res = await postPlan(admin, extra);
    expect(res.status).toBe(400);
    expect(await db.subscriptionPlan.count()).toBe(0);
  });

  it.each([
    ['片方だけ', { fee: 500 }, '月額と通貨は両方指定してください'],
    [
      '片方だけ null',
      { fee: null, currency: 'JPY' },
      '月額と通貨は両方指定するか、両方空にしてください'
    ],
    ['負数', { fee: -1, currency: 'JPY' }, '月額は 0 以上の数値で指定してください'],
    ['JPY の小数', { fee: 1.5, currency: 'JPY' }, '月額は JPY では整数で指定してください'],
    [
      'USD の桁あふれ',
      { fee: 3.555, currency: 'USD' },
      '月額は USD では小数 2 桁までで指定してください'
    ],
    ['通貨が記号', { fee: 500, currency: '¥' }, '通貨']
  ])('エラー文は画面の欄の名前（月額・通貨）で言う（%s）', async (_label, extra, message) => {
    const res = await postPlan(admin, extra);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain(message);
    expect(res.body.error).not.toMatch(/fee|currency/);
  });

  it('USD 3.5 の月額は通り、number で返る', async () => {
    const res = await postPlan(admin, { fee: 3.5, currency: 'USD' });
    expect(res.status).toBe(201);
    expect(res.body.fee).toBe(3.5);
  });

  it('既存プランを返す 200 でも admin には月額が載る', async () => {
    await postPlan(admin, { fee: 300, currency: 'USD' });
    const res = await postPlan(admin);
    expect(res.status).toBe(200);
    expect(res.body.fee).toBe(300);
  });

  it('見られない人（user / money:read 無しのキー）が金額を書くと 403 で、行は作られない', async () => {
    for (const app of [user, keyWithoutMoney]) {
      const res = await postPlan(app, { fee: 500, currency: 'JPY' });
      expect(res.status).toBe(403);
    }
    expect(await db.subscriptionPlan.count()).toBe(0);
  });

  it('見られない人でも金額なしの作成はでき、応答に fee / currency のキーが無い', async () => {
    const res = await postPlan(user);
    expect(res.status).toBe(201);
    expect(res.body).not.toHaveProperty('fee');
    expect(res.body).not.toHaveProperty('currency');
  });
});

describe('PUT /subscription-plans/:id の月額', () => {
  async function seed() {
    return db.subscriptionPlan.create({
      data: { name: 'S', tier: 1, authorId, fee: 500, currency: 'JPY' },
      omit: { fee: false, currency: false }
    });
  }

  it('省略すると変わらない', async () => {
    const plan = await seed();
    const res = await request(admin).put(`/api/subscription-plans/${plan.id}`).send({ name: 'S2' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('S2');
    expect(res.body.fee).toBe(500);
    expect(res.body.currency).toBe('JPY');
  });

  it('値を変えられる', async () => {
    const plan = await seed();
    const res = await request(admin)
      .put(`/api/subscription-plans/${plan.id}`)
      .send({ fee: 0, currency: 'USD' });
    expect(res.status).toBe(200);
    expect(res.body.fee).toBe(0);
    expect(res.body.currency).toBe('USD');
  });

  it('両方 null で消せる', async () => {
    const plan = await seed();
    const res = await request(admin)
      .put(`/api/subscription-plans/${plan.id}`)
      .send({ fee: null, currency: null });
    expect(res.status).toBe(200);
    expect(res.body.fee).toBeNull();
    expect(res.body.currency).toBeNull();
  });

  it('片方だけ / 負数 / 通貨の形が不正なら 400 で、値は変わらない', async () => {
    const plan = await seed();
    for (const body of [
      { fee: 1 },
      { currency: 'JPY' },
      { fee: -5, currency: 'JPY' },
      { fee: 1, currency: 'jpyy' }
    ]) {
      const res = await request(admin).put(`/api/subscription-plans/${plan.id}`).send(body);
      expect(res.status).toBe(400);
    }
    const row = await db.subscriptionPlan.findUnique({
      where: { id: plan.id },
      omit: { fee: false, currency: false }
    });
    expect(row?.fee?.toNumber()).toBe(500);
  });

  it('見られない人が金額を書くと 403、名前だけの更新は通り金額は出ない', async () => {
    const plan = await seed();
    const denied = await request(user)
      .put(`/api/subscription-plans/${plan.id}`)
      .send({ fee: 1, currency: 'JPY' });
    expect(denied.status).toBe(403);
    const ok = await request(keyWithoutMoney)
      .put(`/api/subscription-plans/${plan.id}`)
      .send({ name: 'S3' });
    expect(ok.status).toBe(200);
    expect(ok.body).not.toHaveProperty('fee');
  });
});

describe('GET /subscription-plans の月額の出し分け', () => {
  beforeEach(async () => {
    await db.subscriptionPlan.create({
      data: { name: 'G', tier: 1, authorId, fee: 1200, currency: 'JPY' }
    });
  });

  it('admin セッションと money:read 有りのキーには出る', async () => {
    for (const app of [admin, keyWithMoney]) {
      const res = await request(app).get('/api/subscription-plans');
      expect(res.body[0].fee).toBe(1200);
      expect(res.body[0].currency).toBe('JPY');
    }
  });

  it('user セッションと money:read 無しのキーにはキー自体が出ない', async () => {
    for (const app of [user, keyWithoutMoney]) {
      const res = await request(app).get('/api/subscription-plans');
      expect(res.status).toBe(200);
      expect(res.body[0]).not.toHaveProperty('fee');
      expect(res.body[0]).not.toHaveProperty('currency');
      expect(res.body[0].name).toBe('G');
    }
  });

  it('role が admin でも money:read 無しのキーなら出ない（キーの持ち主で req.user が埋まる）', async () => {
    const res = await request(keyWithoutMoney).get('/api/subscription-plans');
    expect(JSON.stringify(res.body)).not.toContain('1200');
  });
});

describe('説明文は money:read に関係なく返る', () => {
  it('money:read の無いキー・user セッションの GET / POST / PUT に description が載る', async () => {
    await db.subscriptionPlan.create({
      data: { name: 'D', tier: 1, authorId, description: '説明' }
    });
    for (const app of [user, keyWithoutMoney, keyWithMoney, admin]) {
      const res = await request(app).get('/api/subscription-plans');
      expect(res.body[0].description).toBe('説明');
    }
    const created = await postPlan(keyWithoutMoney, { description: '新規' }, 'E');
    expect(created.status).toBe(201);
    expect(created.body.description).toBe('新規');
    const put = await request(keyWithoutMoney)
      .put(`/api/subscription-plans/${created.body.id}`)
      .send({ description: '変更' });
    expect(put.body.description).toBe('変更');
    expect(put.body).not.toHaveProperty('fee');
  });
});

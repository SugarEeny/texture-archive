// @vitest-environment node
/**
 * 決済の投函 `POST /inbox/payments` と一覧 `GET /inbox/payments` の結合テスト
 * （`docs/inbox-extension.md` §16）。
 *
 * `createTestApp` を使わず express を手組みするのは、あちらが errorHandler をルータより先に登録して
 * おり HttpError の status を検証できないため（inbox.test.ts と同じ）。ボディ上限（413）と
 * キーのスコープ（403）は本番と同じ部品（`mountJsonParsers` / `createApiScopeGuard`）を通して固定する。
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
import { INBOX_JSON_LIMIT_BYTES, mountJsonParsers } from '../helpers/jsonBodyParsers';
import type { ApiScope } from '../helpers/apiScopes';

// platform / collectedPayment を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test186.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-payments-'));

const PLATFORM = 'テスト支援サイト';
const OTHER_PLATFORM = '別の支援サイト';

function buildApp(opts: { role?: string; scopes?: ApiScope[] } = {}) {
  const app = express();
  mountJsonParsers(app);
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

function payment(i: number, over: Record<string, unknown> = {}) {
  return {
    paymentId: `PAY-${i}`,
    paidAt: '2026-03-01T13:24:00+09:00',
    amount: 500,
    currency: 'JPY',
    payee: { externalId: 'creator-1', name: '支払先A' },
    ...over
  };
}

const post = (a: express.Express, payments: unknown[], platform = PLATFORM) =>
  request(a).post('/api/inbox/payments').send({ platform, payments });

beforeEach(async () => {
  await db.collectedPayment.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.platform.deleteMany();
  await db.platform.create({ data: { name: PLATFORM } });
  await db.platform.create({ data: { name: OTHER_PLATFORM } });
});

afterAll(async () => {
  await db.collectedPayment.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.platform.deleteMany();
  await db.$disconnect();
});

describe('POST /api/inbox/payments', () => {
  it('保存して件数を返す（新規 → 再投函は unchanged）', async () => {
    const first = await post(app, [payment(1), payment(2)]);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      received: 2,
      created: 2,
      updated: 0,
      unchanged: 0,
      kept: 0
    });
    const again = await post(app, [payment(1), payment(2, { amount: 700 })]);
    expect(again.body).toMatchObject({ created: 0, updated: 1, unchanged: 1 });
    expect(await db.collectedPayment.count()).toBe(2);
  });

  it('空の配列は 200（何も書かない）', async () => {
    const res = await post(app, []);
    expect(res.status).toBe(200);
    expect(res.body.received).toBe(0);
  });

  it('strict: 未知キーは 400（issues を返す）', async () => {
    const res = await request(app)
      .post('/api/inbox/payments')
      .send({ platform: PLATFORM, payments: [], unknown: 1 });
    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.issues)).toBe(true);
  });

  it('同じ投函の中の paymentId の重複は 400 で何も書かない', async () => {
    const res = await post(app, [payment(1), payment(1)]);
    expect(res.status).toBe(400);
    expect(await db.collectedPayment.count()).toBe(0);
  });

  it('負の額は 400', async () => {
    expect((await post(app, [payment(1, { amount: -1 })])).status).toBe(400);
  });

  it('未登録の platform は仮登録（subscription）して受け、応答に platformProvisional: true を付ける', async () => {
    const res = await post(app, [payment(1)], '未登録');

    expect(res.status).toBe(200);
    expect(res.body.platformProvisional).toBe(true);
    const p = await db.platform.findUniqueOrThrow({ where: { name: '未登録' } });
    expect(p).toMatchObject({ provisional: true, sourceName: '未登録', type: 'subscription' });
    await db.collectedPayment.deleteMany({ where: { platformId: p.id } });
    await db.platform.delete({ where: { id: p.id } });
  });

  it('ボディが 3 MiB を超えたら 413（500 にならない）', async () => {
    const res = await request(app)
      .post('/api/inbox/payments')
      .send({ platform: PLATFORM, payments: [], pad: 'x'.repeat(INBOX_JSON_LIMIT_BYTES + 1024) });
    expect(res.status).toBe(413);
  });

  it('admin 以外の Cookie セッションは 403', async () => {
    expect((await post(buildApp({ role: 'user' }), [payment(1)])).status).toBe(403);
  });
});

describe('スコープ（API キー）', () => {
  it('inbox:write のキーは POST できるが GET は 403', async () => {
    const key = buildApp({ scopes: ['inbox:write'] });
    expect((await post(key, [payment(1)])).status).toBe(200);
    const res = await request(key).get('/api/inbox/payments');
    expect(res.status).toBe(403);
    expect(res.body.error).toContain('money:read');
  });

  it('money:read のキーは GET できるが POST は 403', async () => {
    const key = buildApp({ scopes: ['money:read'] });
    expect((await request(key).get('/api/inbox/payments')).status).toBe(200);
    const res = await post(key, [payment(1)]);
    expect(res.status).toBe(403);
    expect(res.body.error).toContain('inbox:write');
  });
});

describe('GET /api/inbox/payments', () => {
  async function seed() {
    await post(app, [
      payment(1, { paidAt: '2026-01-10T00:00:00+09:00' }),
      payment(2, {
        paidAt: '2026-03-10T00:00:00+09:00',
        payee: { externalId: 'creator-2', name: '支払先B' }
      }),
      payment(3, { paidAt: '2026-02-10T00:00:00+09:00' })
    ]);
    await post(app, [payment(9, { paidAt: '2026-04-01T00:00:00+09:00' })], OTHER_PLATFORM);
  }

  it('paidDay の降順で、金額・支払先・取り込み先の契約 id・skipped を含む', async () => {
    await seed();
    const res = await request(app).get('/api/inbox/payments').query({ platform: PLATFORM });
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { paymentId: string }) => i.paymentId)).toEqual([
      'PAY-2',
      'PAY-3',
      'PAY-1'
    ]);
    expect(res.body).toMatchObject({ total: 3, page: 1 });
    expect(res.body.items[0]).toMatchObject({
      platform: PLATFORM,
      paymentId: 'PAY-2',
      paidDay: '2026-03-10',
      amount: 500,
      currency: 'JPY',
      payee: { externalId: 'creator-2', name: '支払先B' },
      contractId: null,
      skipped: false
    });
  });

  it('platform 無指定は全プラットフォーム、未登録の platform は空', async () => {
    await seed();
    expect((await request(app).get('/api/inbox/payments')).body.total).toBe(4);
    expect(
      (await request(app).get('/api/inbox/payments').query({ platform: '未登録' })).body
    ).toMatchObject({
      items: [],
      total: 0
    });
  });

  it('payee（externalId）で絞れる', async () => {
    await seed();
    const res = await request(app).get('/api/inbox/payments').query({ payee: 'creator-2' });
    expect(res.body.items.map((i: { paymentId: string }) => i.paymentId)).toEqual(['PAY-2']);
  });

  it('state=pending|imported|skipped で絞れる', async () => {
    await seed();
    const contract = await db.subscriptionContract.create({
      data: {
        platformId: (await db.platform.findUniqueOrThrow({ where: { name: PLATFORM } })).id,
        amount: 500,
        currency: 'JPY',
        cycle: 'monthly',
        startedAt: new Date('2026-01-01T00:00:00.000Z')
      }
    });
    await db.collectedPayment.updateMany({
      where: { paymentId: 'PAY-1' },
      data: { contractId: contract.id }
    });
    await db.collectedPayment.updateMany({
      where: { paymentId: 'PAY-3' },
      data: { skippedAt: new Date() }
    });

    const ids = async (state: string) =>
      (
        (await request(app).get('/api/inbox/payments').query({ platform: PLATFORM, state })).body
          .items as { paymentId: string }[]
      ).map((i) => i.paymentId);
    expect(await ids('pending')).toEqual(['PAY-2']);
    expect(await ids('imported')).toEqual(['PAY-1']);
    expect(await ids('skipped')).toEqual(['PAY-3']);
  });

  it('ページング（page / pageSize、上限は丸める）', async () => {
    await seed();
    const res = await request(app)
      .get('/api/inbox/payments')
      .query({ platform: PLATFORM, page: 2, pageSize: 2 });
    expect(res.body).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(res.body.items.map((i: { paymentId: string }) => i.paymentId)).toEqual(['PAY-1']);
    const huge = await request(app).get('/api/inbox/payments').query({ pageSize: 100000 });
    expect(huge.body.pageSize).toBe(100);
  });

  it('admin 以外の Cookie セッションは 403', async () => {
    expect((await request(buildApp({ role: 'user' })).get('/api/inbox/payments')).status).toBe(403);
  });
});

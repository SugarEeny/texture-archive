// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import type { RequestHandler } from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { errorHandler } from '../middleware/errorHandler';
import { createSubscriptionContractsRouter } from './subscriptionContracts';
import { stubAuth } from '../test/stubAuth';

// subscriptionPlan / platform / creator を deleteMany するため専用 numbered DB を使う
// （共有 test.db だと subscriptionPlans.test.ts と fileParallelism で衝突する）
const testDbPath = path.resolve(__dirname, '../../prisma/test68.db');
const db = createDb(`file:${testDbPath}`);

const buildApp = (auth: RequestHandler) => {
  const a = express();
  a.use(express.json());
  a.use(auth);
  a.use('/api', createSubscriptionContractsRouter(db));
  a.use(errorHandler);
  return a;
};

/** 既定は admin（stubAuth の既定ロール） */
let app: express.Application;
/** role='user'。金額を含む GET も塞がれていることを確かめる */
let userApp: express.Application;

let planId: number;
let otherPlanId: number;
let platformId: number;

const clean = async () => {
  await db.collectedPayment.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.platform.deleteMany();
  await db.creator.deleteMany();
};

beforeEach(async () => {
  await clean();
  const creator = await db.creator.create({ data: { name: '作者A' } });
  const plan = await db.subscriptionPlan.create({
    data: { name: 'プレミアム', tier: 1, authorId: creator.id }
  });
  const otherPlan = await db.subscriptionPlan.create({
    data: { name: 'スタンダード', tier: 2, authorId: creator.id }
  });
  const platform = await db.platform.create({
    data: { name: 'サンプルサブスクA', type: 'subscription' }
  });
  planId = plan.id;
  otherPlanId = otherPlan.id;
  platformId = platform.id;
  app = buildApp(stubAuth());
  userApp = buildApp(stubAuth({ id: 'plain-user', role: 'user' }));
});

afterEach(clean);

/** 有効な最小 body。テストごとに差分だけ上書きする */
const body = (extra: Record<string, unknown> = {}) => ({
  planId,
  amount: 980,
  cycle: 'monthly',
  startedAt: '2026-01-01',
  ...extra
});

const post = (extra: Record<string, unknown> = {}) =>
  request(app).post('/api/subscription-contracts').send(body(extra));

describe('CRUD 一巡', () => {
  it('POST → GET → PUT → DELETE が通る', async () => {
    const created = await post({ note: 'メモ' });
    expect(created.status).toBe(201);
    expect(created.body.id).toBeGreaterThan(0);

    const list = await request(app).get('/api/subscription-contracts');
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].note).toBe('メモ');

    const updated = await request(app)
      .put(`/api/subscription-contracts/${created.body.id}`)
      .send(body({ amount: 1200, endedAt: '2026-06-01' }));
    expect(updated.status).toBe(200);
    expect(updated.body.amount).toBe(1200);
    expect(updated.body.endedAt).toBe('2026-06-01');

    const removed = await request(app).delete(`/api/subscription-contracts/${created.body.id}`);
    expect(removed.status).toBe(200);
    const after = await request(app).get('/api/subscription-contracts');
    expect(after.body).toEqual([]);
  });

  it('契約が0件なら空配列', async () => {
    const res = await request(app).get('/api/subscription-contracts');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('存在しない ID の PUT / DELETE は 404', async () => {
    expect((await request(app).put('/api/subscription-contracts/99999').send(body())).status).toBe(
      404
    );
    expect((await request(app).delete('/api/subscription-contracts/99999')).status).toBe(404);
  });

  it('GET は対象の表示名を返す（廃止済みプランも含む）', async () => {
    await post();
    await db.subscriptionPlan.update({
      where: { id: planId },
      data: { archivedAt: new Date('2026-05-01') }
    });
    const res = await request(app).get('/api/subscription-contracts');
    expect(res.status).toBe(200);
    // 廃止済みでも過去契約を編集できる必要があるので落とさない
    expect(res.body).toHaveLength(1);
    expect(res.body[0].targetKind).toBe('plan');
    expect(res.body[0].targetName).toBe('作者A / プレミアム');
  });

  it('プラットフォーム契約も作れる', async () => {
    const res = await request(app)
      .post('/api/subscription-contracts')
      .send({ platformId, amount: 980, cycle: 'monthly', startedAt: '2026-01-01' });
    expect(res.status).toBe(201);
    expect(res.body.targetKind).toBe('platform');
    expect(res.body.targetName).toBe('サンプルサブスクA');
  });

  it('存在しない契約対象は 400', async () => {
    const res = await request(app)
      .post('/api/subscription-contracts')
      .send({ planId: 99999, amount: 980, cycle: 'monthly', startedAt: '2026-01-01' });
    expect(res.status).toBe(400);
  });
});

describe('結ばれた決済の件数（paymentCount）', () => {
  /** 契約に結ぶ決済を n 件作る（platform は契約対象のプラットフォームを流用） */
  async function linkPayments(contractId: number, n: number) {
    for (let i = 0; i < n; i++) {
      await db.collectedPayment.create({
        data: {
          platformId,
          paymentId: `pay-${contractId}-${i}`,
          paidAt: new Date('2026-01-15T00:00:00.000Z'),
          paidDay: '2026-01-15',
          amount: 980,
          currency: 'JPY',
          payeeExternalId: 'payee-1',
          payeeName: '支払先',
          contractId
        }
      });
    }
  }

  it('決済が結ばれていない契約は 0、結ばれていれば件数を返す（一覧・作成・更新とも）', async () => {
    const created = await post();
    expect(created.body.paymentCount).toBe(0);
    await linkPayments(created.body.id, 3);

    const list = await request(app).get('/api/subscription-contracts');
    expect(list.body[0].paymentCount).toBe(3);

    const updated = await request(app)
      .put(`/api/subscription-contracts/${created.body.id}`)
      .send(body({ amount: 1200 }));
    expect(updated.body.paymentCount).toBe(3);
  });

  it('契約ごとに別々に数える', async () => {
    const a = await post();
    const b = await post({ planId: otherPlanId });
    await linkPayments(a.body.id, 2);
    const list = await request(app).get('/api/subscription-contracts');
    const counts = Object.fromEntries(
      list.body.map((c: { id: number; paymentCount: number }) => [c.id, c.paymentCount])
    );
    expect(counts).toEqual({ [a.body.id]: 2, [b.body.id]: 0 });
  });

  it('契約を削除すると、結ばれていた決済は消えずに未取り込みへ戻る', async () => {
    const created = await post();
    await linkPayments(created.body.id, 2);
    await request(app).delete(`/api/subscription-contracts/${created.body.id}`);
    const payments = await db.collectedPayment.findMany();
    expect(payments).toHaveLength(2);
    expect(payments.every((p) => p.contractId === null)).toBe(true);
  });
});

describe('日付は YYYY-MM-DD で読み書きする', () => {
  // フロントは <input type="date"> の値を素通しする。ISO instant を返すと
  // ローカル時刻換算が挟まり UTC 以西で1日ずれる
  it('POST → GET のラウンドトリップで日付が変わらない', async () => {
    const created = await post({ startedAt: '2026-01-15', endedAt: '2026-03-31' });
    expect(created.body.startedAt).toBe('2026-01-15');
    expect(created.body.endedAt).toBe('2026-03-31');

    const list = await request(app).get('/api/subscription-contracts');
    expect(list.body[0].startedAt).toBe('2026-01-15');
    expect(list.body[0].endedAt).toBe('2026-03-31');
  });

  it('DB には UTC 00:00 の DateTime で入る', async () => {
    const created = await post({ startedAt: '2026-01-15' });
    const row = await db.subscriptionContract.findUnique({ where: { id: created.body.id } });
    expect(row?.startedAt.toISOString()).toBe('2026-01-15T00:00:00.000Z');
  });

  it('フル ISO instant は 400', async () => {
    const res = await post({ startedAt: '2026-01-15T00:00:00.000Z' });
    expect(res.status).toBe(400);
  });
});

describe('入力検証', () => {
  it('planId と platformId の両方を送ると 400', async () => {
    const res = await post({ platformId });
    expect(res.status).toBe(400);
  });

  it('planId も platformId も無いと 400', async () => {
    const res = await request(app)
      .post('/api/subscription-contracts')
      .send({ amount: 980, cycle: 'monthly', startedAt: '2026-01-01' });
    expect(res.status).toBe(400);
  });

  it('cycle=once に endedAt を付けると 400', async () => {
    const res = await post({ cycle: 'once', endedAt: '2026-02-01' });
    expect(res.status).toBe(400);
  });

  it('endedAt < startedAt は 400、同じ日は 1 日の契約として 201', async () => {
    expect((await post({ endedAt: '2025-12-31' })).status).toBe(400);
    expect((await post({ endedAt: '2026-01-01' })).status).toBe(201);
  });

  it('JPY は baseAmount を自動で埋め、非 JPY は手動換算が無ければ null', async () => {
    const jpy = await post();
    expect(jpy.body.baseAmount).toBe(980);

    const usd = await post({ planId: otherPlanId, amount: 5, currency: 'USD' });
    expect(usd.body.baseAmount).toBeNull();

    await request(app).delete(`/api/subscription-contracts/${usd.body.id}`);
    const manual = await post({
      planId: otherPlanId,
      amount: 5,
      currency: 'USD',
      baseAmount: 750
    });
    expect(manual.body.baseAmount).toBe(750);
  });
});

describe('期間の重複', () => {
  it('同じ対象で期間が重なると 409', async () => {
    await post({ startedAt: '2026-01-01', endedAt: '2026-06-01' });
    const res = await post({ startedAt: '2026-03-01' });
    expect(res.status).toBe(409);
  });

  it('翌日から始まる（前の endedAt の翌日 == 次の startedAt）は作れる', async () => {
    await post({ startedAt: '2026-01-01', endedAt: '2026-05-31' });
    const res = await post({ startedAt: '2026-06-01' });
    expect(res.status).toBe(201);
  });

  it('同じ日に終わって始まる（前の endedAt == 次の startedAt）は 409', async () => {
    await post({ startedAt: '2026-01-01', endedAt: '2026-06-01' });
    const res = await post({ startedAt: '2026-06-01' });
    expect(res.status).toBe(409);
  });

  it('期間が離れた再契約（同じ planId）は作れる', async () => {
    await post({ startedAt: '2024-01-01', endedAt: '2024-06-01' });
    const res = await post({ startedAt: '2026-01-01' });
    expect(res.status).toBe(201);
  });

  it('別の対象なら期間が重なっても作れる', async () => {
    await post({ startedAt: '2026-01-01' });
    expect((await post({ planId: otherPlanId, startedAt: '2026-01-01' })).status).toBe(201);
    const res = await request(app)
      .post('/api/subscription-contracts')
      .send({ platformId, amount: 980, cycle: 'monthly', startedAt: '2026-01-01' });
    expect(res.status).toBe(201);
  });

  it('cycle=once は重複チェックを受けない', async () => {
    await post({ startedAt: '2026-01-01' });
    const res = await post({ cycle: 'once', amount: 3000, startedAt: '2026-03-01' });
    expect(res.status).toBe(201);
  });

  it('更新時に自分自身を重複と見なさない', async () => {
    const created = await post({ startedAt: '2026-01-01' });
    const res = await request(app)
      .put(`/api/subscription-contracts/${created.body.id}`)
      .send(body({ startedAt: '2026-01-01', amount: 1500 }));
    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(1500);
  });

  it('更新で他の契約に重なると 409', async () => {
    await post({ startedAt: '2026-01-01', endedAt: '2026-05-31' });
    const second = await post({ startedAt: '2026-06-01' });
    const res = await request(app)
      .put(`/api/subscription-contracts/${second.body.id}`)
      .send(body({ startedAt: '2026-03-01' }));
    expect(res.status).toBe(409);
  });
});

describe('externalRef の一意制約', () => {
  // SQLite は NULL != NULL なので manual（externalRef=null）は何行でも作れる
  it('externalRef が null の契約は何行でも作れる', async () => {
    expect((await post({ startedAt: '2020-01-01', endedAt: '2020-02-01' })).status).toBe(201);
    expect((await post({ startedAt: '2021-01-01', endedAt: '2021-02-01' })).status).toBe(201);
    expect((await post({ startedAt: '2022-01-01', endedAt: '2022-02-01' })).status).toBe(201);
    const list = await request(app).get('/api/subscription-contracts');
    expect(list.body).toHaveLength(3);
  });

  it('同じ source で externalRef が重複すると 409', async () => {
    await post({
      source: 'email',
      externalRef: 'msg-1',
      startedAt: '2020-01-01',
      endedAt: '2020-02-01'
    });
    const res = await post({
      source: 'email',
      externalRef: 'msg-1',
      startedAt: '2021-01-01',
      endedAt: '2021-02-01'
    });
    expect(res.status).toBe(409);
  });
});

describe('admin 限定', () => {
  // 契約は金額そのもの。writeGuard は GET を素通しするのでルータ側で塞ぐ
  it('role=user は GET も 403', async () => {
    const res = await request(userApp).get('/api/subscription-contracts');
    expect(res.status).toBe(403);
  });

  it('role=user は POST / PUT / DELETE も 403', async () => {
    expect((await request(userApp).post('/api/subscription-contracts').send(body())).status).toBe(
      403
    );
    expect((await request(userApp).put('/api/subscription-contracts/1').send(body())).status).toBe(
      403
    );
    expect((await request(userApp).delete('/api/subscription-contracts/1')).status).toBe(403);
  });

  it('ガードはパス限定（同じアプリの他ルートを 403 にしない）', async () => {
    // router.use(createRequireAdmin()) と書くと本ルータを素通りする他の /api まで塞がる
    const a = express();
    a.use(express.json());
    a.use(stubAuth({ id: 'plain-user', role: 'user' }));
    a.use('/api', createSubscriptionContractsRouter(db));
    a.get('/api/other', (_req, res) => {
      res.json({ ok: true });
    });
    a.use(errorHandler);
    const res = await request(a).get('/api/other');
    expect(res.status).toBe(200);
  });
});

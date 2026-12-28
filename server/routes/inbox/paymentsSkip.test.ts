// @vitest-environment node
/**
 * `POST /inbox/payments/skip`（決済に「取り込まない」印を付け外しする）の結合テスト。
 * 登録関数を直接 express に載せて検証する（`index.ts` への登録とスコープは別の段）。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express, { Router } from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { registerPaymentsSkipRoutes } from './paymentsSkip';

// collectedPayment / subscriptionContract / platform を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test189.db');

let platformId = 0;
let seq = 0;

const app = (() => {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ role: 'admin' }));
  const router = Router();
  registerPaymentsSkipRoutes(router, db);
  a.use('/api', router);
  a.use(errorHandler);
  return a;
})();

const post = (body: Record<string, unknown>) =>
  request(app).post('/api/inbox/payments/skip').send(body);

function addPayment(over: { contractId?: number | null; skippedAt?: Date | null } = {}) {
  seq += 1;
  return db.collectedPayment.create({
    data: {
      platformId,
      paymentId: `PAY-${seq}`,
      paidAt: new Date('2026-01-10T03:00:00.000Z'),
      paidDay: '2026-01-10',
      amount: 500,
      currency: 'JPY',
      payeeExternalId: 'payee-1',
      payeeName: '支払先A',
      contractId: over.contractId ?? null,
      skippedAt: over.skippedAt ?? null
    }
  });
}

const skippedAtOf = async (id: number) =>
  (await db.collectedPayment.findUniqueOrThrow({ where: { id } })).skippedAt;

async function clearAll() {
  await db.collectedPayment.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  await clearAll();
  platformId = (await db.platform.create({ data: { name: 'テスト支援サイト' } })).id;
});

afterAll(async () => {
  await clearAll();
  await db.$disconnect();
});

describe('POST /inbox/payments/skip', () => {
  it('印を付ける。応答は変わった件数', async () => {
    const a = await addPayment();
    const b = await addPayment();

    const res = await post({ paymentIds: [a.id, b.id], skipped: true });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ updated: 2 });
    expect(await skippedAtOf(a.id)).not.toBeNull();
    expect(await skippedAtOf(b.id)).not.toBeNull();
  });

  it('印を外す', async () => {
    const a = await addPayment({ skippedAt: new Date('2026-02-01T00:00:00.000Z') });

    const res = await post({ paymentIds: [a.id], skipped: false });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ updated: 1 });
    expect(await skippedAtOf(a.id)).toBeNull();
  });

  it('冪等: 付いている印は書き換えず（時刻を保つ）、外れているものを外しても変わらない', async () => {
    const at = new Date('2026-02-01T00:00:00.000Z');
    const marked = await addPayment({ skippedAt: at });
    const plain = await addPayment();

    const again = await post({ paymentIds: [marked.id], skipped: true });
    expect(again.body).toEqual({ updated: 0 });
    expect((await skippedAtOf(marked.id))?.toISOString()).toBe(at.toISOString());

    const unmark = await post({ paymentIds: [plain.id], skipped: false });
    expect(unmark.status).toBe(200);
    expect(unmark.body).toEqual({ updated: 0 });
  });

  it('取り込み済み（契約あり）の決済は印を付けられない（400）。他の決済にも付けない', async () => {
    const contract = await db.subscriptionContract.create({
      data: {
        platformId,
        amount: 500,
        currency: 'JPY',
        baseAmount: 500,
        baseCurrency: 'JPY',
        cycle: 'monthly',
        startedAt: new Date('2026-01-10T00:00:00.000Z'),
        source: 'inbox'
      }
    });
    const imported = await addPayment({ contractId: contract.id });
    const plain = await addPayment();

    const res = await post({ paymentIds: [plain.id, imported.id], skipped: true });

    expect(res.status).toBe(400);
    expect(await skippedAtOf(plain.id)).toBeNull();
    expect(await skippedAtOf(imported.id)).toBeNull();
  });

  it('存在しない id が混じれば 404 で、何も変えない', async () => {
    const a = await addPayment();
    const res = await post({ paymentIds: [a.id, 999999], skipped: true });
    expect(res.status).toBe(404);
    expect(await skippedAtOf(a.id)).toBeNull();
  });

  it('形が不正なら 400（空・skipped が無い・知らないキー）', async () => {
    const a = await addPayment();
    expect((await post({ paymentIds: [], skipped: true })).status).toBe(400);
    expect((await post({ paymentIds: [a.id] })).status).toBe(400);
    expect((await post({ paymentIds: [a.id], skipped: true, extra: 1 })).status).toBe(400);
  });
});

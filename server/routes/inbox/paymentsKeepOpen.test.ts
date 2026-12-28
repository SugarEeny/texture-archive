// @vitest-environment node
/**
 * `POST /inbox/payments/keep-open`（終了の案を「継続のまま」にして見送る）の結合テスト。
 * 登録関数を直接 express に載せて検証する。案の再計算・import は実際のルートを同じ DB で使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import os from 'os';
import request from 'supertest';
import express, { Router } from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { registerPaymentsKeepOpenRoutes } from './paymentsKeepOpen';
import { registerPaymentsImportRoutes } from './paymentsImport';

// collectedPayment / subscriptionContract / platform を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test190.db');

const PLATFORM = 'テスト支援サイト';
const PAYEE = 'payee-1';
let platformId = 0;
let seq = 0;
let today = '2026-03-15';

const app = (() => {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ role: 'admin' }));
  const router = Router();
  registerPaymentsKeepOpenRoutes(router, db, { today: async () => today });
  registerPaymentsImportRoutes(router, db, { dataDir: os.tmpdir(), today: async () => today });
  a.use('/api', router);
  a.use(errorHandler);
  return a;
})();

const day = (d: string) => new Date(`${d}T00:00:00.000Z`);

function addPayment(paidDay: string, contractId: number | null = null) {
  seq += 1;
  return db.collectedPayment.create({
    data: {
      platformId,
      paymentId: `PAY-${seq}`,
      paidAt: new Date(`${paidDay}T03:00:00.000Z`),
      paidDay,
      amount: 500,
      currency: 'JPY',
      payeeExternalId: PAYEE,
      payeeName: '支払先A',
      contractId
    }
  });
}

const addContract = () =>
  db.subscriptionContract.create({
    data: {
      platformId,
      amount: 500,
      currency: 'JPY',
      baseAmount: 500,
      baseCurrency: 'JPY',
      cycle: 'monthly',
      startedAt: day('2026-01-10'),
      source: 'inbox'
    }
  });

const keepOpen = (body: Record<string, unknown>) =>
  request(app)
    .post('/api/inbox/payments/keep-open')
    .send({ platform: PLATFORM, payee: { externalId: PAYEE }, ...body });
const importBody = (body: Record<string, unknown>) =>
  request(app)
    .post('/api/inbox/payments/import')
    .send({ platform: PLATFORM, payee: { externalId: PAYEE }, ...body });

const dismissedOf = async (id: number) =>
  (await db.subscriptionContract.findUniqueOrThrow({ where: { id } })).dismissedEndDay;

async function clearAll() {
  await db.collectedPayment.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.platform.deleteMany();
}

/** 継続中の契約に 1〜2 月の決済が結ばれ、算出した最後の日（2026-03-09）が今日以前の状態 */
async function seedStopped() {
  const contract = await addContract();
  const a = await addPayment('2026-01-10', contract.id);
  const b = await addPayment('2026-02-10', contract.id);
  return { contract, linked: [a.id, b.id] };
}

beforeEach(async () => {
  today = '2026-03-15';
  await clearAll();
  platformId = (await db.platform.create({ data: { name: PLATFORM } })).id;
});

afterAll(async () => {
  await clearAll();
  await db.$disconnect();
});

describe('POST /inbox/payments/keep-open', () => {
  it('end 案の終わりと一致すれば dismissedEndDay を書く。応答は契約 id', async () => {
    const { contract } = await seedStopped();

    const res = await keepOpen({ contractId: contract.id, endedAt: '2026-03-09' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ contractId: contract.id });
    expect(await dismissedOf(contract.id)).toBe('2026-03-09');
    // 契約の終わりそのものは変えない（継続のまま）
    expect(
      (await db.subscriptionContract.findUniqueOrThrow({ where: { id: contract.id } })).endedAt
    ).toBeNull();
  });

  it('見送った後は end の案が出ない（end の取り込みは 409）。冪等で、もう一度送っても 409', async () => {
    const { contract, linked } = await seedStopped();
    await keepOpen({ contractId: contract.id, endedAt: '2026-03-09' });

    const end = await importBody({ kind: 'end', contractId: contract.id, paymentIds: linked });
    expect(end.status).toBe(409);
    const again = await keepOpen({ contractId: contract.id, endedAt: '2026-03-09' });
    expect(again.status).toBe(409);
  });

  it('次の決済を結ぶ（extend）と終わりが動くので、印は効かなくなり end がまた出る', async () => {
    const { contract } = await seedStopped();
    await keepOpen({ contractId: contract.id, endedAt: '2026-03-09' });

    const fresh = await addPayment('2026-03-10');
    const extend = await importBody({
      kind: 'extend',
      contractId: contract.id,
      paymentIds: [fresh.id]
    });
    expect(extend.status).toBe(200);

    // 今日を進める: 算出した最後の日は 2026-04-09 になり、印（03-09）とは違うので end の案が出る
    today = '2026-04-20';
    const linked = await db.collectedPayment.findMany({ where: { contractId: contract.id } });
    const end = await importBody({
      kind: 'end',
      contractId: contract.id,
      paymentIds: linked.map((p) => p.id)
    });
    expect(end.status).toBe(200);
  });

  it('古い endedAt（案の終わりと違う）は 409 で、何も書かない', async () => {
    const { contract } = await seedStopped();
    const res = await keepOpen({ contractId: contract.id, endedAt: '2026-04-09' });
    expect(res.status).toBe(409);
    expect(await dismissedOf(contract.id)).toBeNull();
  });

  it('end 案の無い契約（まだ止まっていない・手入力）は 409', async () => {
    const contract = await addContract();
    await addPayment('2026-01-10', contract.id);
    await addPayment('2026-02-10', contract.id);
    today = '2026-03-09';
    expect((await keepOpen({ contractId: contract.id, endedAt: '2026-03-09' })).status).toBe(409);

    const manual = await addContract();
    expect((await keepOpen({ contractId: manual.id, endedAt: '2026-03-09' })).status).toBe(409);
  });

  it('存在しない契約・支払先は 404、未登録のプラットフォームと形の不正は 400', async () => {
    await seedStopped();
    expect((await keepOpen({ contractId: 999999, endedAt: '2026-03-09' })).status).toBe(404);
    const nobody = await request(app)
      .post('/api/inbox/payments/keep-open')
      .send({
        platform: PLATFORM,
        payee: { externalId: 'nobody' },
        contractId: 1,
        endedAt: '2026-03-09'
      });
    expect(nobody.status).toBe(404);
    const bad = await request(app)
      .post('/api/inbox/payments/keep-open')
      .send({
        platform: '未登録',
        payee: { externalId: PAYEE },
        contractId: 1,
        endedAt: '2026-03-09'
      });
    expect(bad.status).toBe(400);
    expect((await keepOpen({ contractId: 1, endedAt: 'x' })).status).toBe(400);
    expect((await keepOpen({ contractId: 1 })).status).toBe(400);
  });
});

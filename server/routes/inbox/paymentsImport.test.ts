// @vitest-environment node
/**
 * `POST /inbox/payments/import`（決済の案を契約として確定する）の結合テスト。
 * 登録関数を直接 express に載せて検証する（`index.ts` への登録とスコープは別の段）。
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import request from 'supertest';
import express, { Router } from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { registerPaymentsImportRoutes } from './paymentsImport';
import { saveProfileImage } from '../../helpers/inbox/creatorProfiles/profileImageStore';
import { savePlanImage } from '../../helpers/inbox/plans/planImageStore';

// プラン反映の失敗を再現する（本物は DB の障害でしか落ちない）。通常は本物をそのまま通す
const reflection = vi.hoisted(() => ({ failNext: false }));
vi.mock('../../helpers/inbox/plans/applyPlanReflection', async (importActual) => {
  const actual =
    await importActual<typeof import('../../helpers/inbox/plans/applyPlanReflection')>();
  return {
    ...actual,
    applyPlanReflection: (...args: Parameters<typeof actual.applyPlanReflection>) => {
      if (reflection.failNext) {
        reflection.failNext = false;
        return Promise.reject(new Error('反映の失敗（テスト）'));
      }
      return actual.applyPlanReflection(...args);
    }
  };
});

// collectedPayment / subscriptionContract / platform / creator を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test188.db');

const PLATFORM = 'テスト支援サイト';
const PAYEE = 'payee-1';
let platformId = 0;
let creatorId = 0;
let planId = 0;
let seq = 0;
let today = '2026-03-15';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-payments-import-'));

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role: 'admin' }));
  const router = Router();
  registerPaymentsImportRoutes(router, db, { dataDir, today: async () => today });
  app.use('/api', router);
  app.use(errorHandler);
  return app;
}
const app = buildApp();

async function addPayment(
  paidDay: string,
  over: Partial<{
    amount: number;
    contractId: number | null;
    skippedAt: Date | null;
    payeeExternalId: string;
    currency: string;
  }> = {}
) {
  seq += 1;
  return db.collectedPayment.create({
    data: {
      platformId,
      paymentId: `PAY-${seq}`,
      paidAt: new Date(`${paidDay}T03:00:00.000Z`),
      paidDay,
      amount: over.amount ?? 500,
      currency: over.currency ?? 'JPY',
      payeeExternalId: over.payeeExternalId ?? PAYEE,
      payeeName: '支払先A',
      contractId: over.contractId ?? null,
      skippedAt: over.skippedAt ?? null
    }
  });
}

async function addContract(over: Record<string, unknown> = {}) {
  return db.subscriptionContract.create({
    data: {
      platformId,
      amount: 500,
      currency: 'JPY',
      baseAmount: 500,
      baseCurrency: 'JPY',
      cycle: 'monthly',
      startedAt: new Date('2026-01-10T00:00:00.000Z'),
      endedAt: null,
      source: 'inbox',
      ...over
    }
  });
}

const importBody = (over: Record<string, unknown>) => ({
  platform: PLATFORM,
  payee: { externalId: PAYEE },
  ...over
});
const post = (body: Record<string, unknown>) =>
  request(app).post('/api/inbox/payments/import').send(importBody(body));
const idsOf = (rows: { id: number }[]) => rows.map((r) => r.id);

/** 受け皿の行に画像を持たせる（投函で届いた画像の代わり） */
async function attachImage(rowId: number, planExternalId: string) {
  const bytes = await sharp({
    create: { width: 8, height: 4, channels: 3, background: { r: 9, g: 0, b: 0 } }
  })
    .png()
    .toBuffer();
  const saved = await savePlanImage(dataDir, platformId, PAYEE, planExternalId, {
    bytes,
    format: 'png'
  });
  await db.collectedPlan.update({
    where: { id: rowId },
    data: { imagePath: saved.path, imageHash: saved.sha256 }
  });
  return saved;
}

async function clearAll() {
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPlan.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.collectedPayment.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  today = '2026-03-15';
  await clearAll();
  platformId = (await db.platform.create({ data: { name: PLATFORM } })).id;
  creatorId = (await db.creator.create({ data: { name: '作家A' } })).id;
  planId = (
    await db.subscriptionPlan.create({ data: { name: '標準', tier: 1, authorId: creatorId } })
  ).id;
});

afterAll(async () => {
  await clearAll();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /inbox/payments/import: new', () => {
  it('契約を作り（source=inbox）、決済を結ぶ。応答は契約 id と結んだ件数', async () => {
    const ps = [
      await addPayment('2026-01-10'),
      await addPayment('2026-02-10'),
      await addPayment('2026-03-10')
    ];

    const res = await post({ kind: 'new', paymentIds: idsOf(ps), target: { platformId } });

    expect(res.status).toBe(200);
    expect(res.body.linked).toBe(3);
    const contract = await db.subscriptionContract.findUniqueOrThrow({
      where: { id: res.body.contractId }
    });
    expect(contract).toMatchObject({
      source: 'inbox',
      cycle: 'monthly',
      platformId,
      planId: null,
      currency: 'JPY',
      note: null,
      externalRef: null
    });
    expect(Number(contract.amount)).toBe(500);
    expect(contract.startedAt.toISOString()).toBe('2026-01-10T00:00:00.000Z');
    expect(contract.endedAt).toBeNull();
    const linked = await db.collectedPayment.findMany({ where: { id: { in: idsOf(ps) } } });
    expect(linked.every((p) => p.contractId === contract.id)).toBe(true);
  });

  it('プランを対象にでき、人が直した開始日・額・通貨を使える', async () => {
    const ps = [await addPayment('2026-01-10'), await addPayment('2026-02-10')];

    const res = await post({
      kind: 'new',
      paymentIds: idsOf(ps),
      target: { planId },
      startedAt: '2026-01-01',
      amount: 600,
      currency: 'JPY'
    });

    expect(res.status).toBe(200);
    const contract = await db.subscriptionContract.findUniqueOrThrow({
      where: { id: res.body.contractId }
    });
    expect(contract.planId).toBe(planId);
    expect(Number(contract.amount)).toBe(600);
    expect(contract.startedAt.toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('終了した期間は endedAt も入る（案の値）', async () => {
    today = '2026-06-01';
    const ps = [await addPayment('2026-01-10'), await addPayment('2026-02-10')];
    const res = await post({ kind: 'new', paymentIds: idsOf(ps), target: { platformId } });
    const contract = await db.subscriptionContract.findUniqueOrThrow({
      where: { id: res.body.contractId }
    });
    expect(contract.endedAt?.toISOString()).toBe('2026-03-09T00:00:00.000Z');
  });

  it('once の案も契約になる（endedAt なし）', async () => {
    const a = await addPayment('2026-01-10', { amount: 500 });
    const b = await addPayment('2026-01-20', { amount: 1000 });
    const res = await post({ kind: 'new', paymentIds: [b.id], target: { platformId } });
    expect(res.status).toBe(200);
    const contract = await db.subscriptionContract.findUniqueOrThrow({
      where: { id: res.body.contractId }
    });
    expect(contract).toMatchObject({ cycle: 'once', endedAt: null });
    expect(Number(contract.amount)).toBe(1000);
    expect(
      (await db.collectedPayment.findUniqueOrThrow({ where: { id: a.id } })).contractId
    ).toBeNull();
  });

  it('target が無ければ 400', async () => {
    const ps = [await addPayment('2026-01-10')];
    const res = await post({ kind: 'new', paymentIds: idsOf(ps) });
    expect(res.status).toBe(400);
  });
});

describe('POST /inbox/payments/import: extend / end', () => {
  it('extend: 未取り込みを契約に結び、終わりが算出値と違えば更新する（終了 → 継続中）', async () => {
    const contract = await addContract({ endedAt: new Date('2026-03-10T00:00:00.000Z') });
    await addPayment('2026-01-10', { contractId: contract.id });
    await addPayment('2026-02-10', { contractId: contract.id });
    const fresh = await addPayment('2026-03-10');

    const res = await post({ kind: 'extend', contractId: contract.id, paymentIds: [fresh.id] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ contractId: contract.id, linked: 1 });
    expect(
      (await db.collectedPayment.findUniqueOrThrow({ where: { id: fresh.id } })).contractId
    ).toBe(contract.id);
    expect(
      (await db.subscriptionContract.findUniqueOrThrow({ where: { id: contract.id } })).endedAt
    ).toBeNull();
  });

  it('end: 止まった契約に算出した最後の日を入れる', async () => {
    today = '2026-03-10';
    const contract = await addContract();
    await addPayment('2026-01-10', { contractId: contract.id });
    await addPayment('2026-02-10', { contractId: contract.id });
    const linked = await db.collectedPayment.findMany({ where: { contractId: contract.id } });

    const res = await post({ kind: 'end', contractId: contract.id, paymentIds: idsOf(linked) });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ contractId: contract.id, linked: 0 });
    const row = await db.subscriptionContract.findUniqueOrThrow({ where: { id: contract.id } });
    expect(row.endedAt?.toISOString()).toBe('2026-03-09T00:00:00.000Z');
  });

  it('end: まだ止まっていなければ案が無いので 409', async () => {
    today = '2026-03-09';
    const contract = await addContract();
    await addPayment('2026-01-10', { contractId: contract.id });
    await addPayment('2026-02-10', { contractId: contract.id });
    const linked = await db.collectedPayment.findMany({ where: { contractId: contract.id } });
    const res = await post({ kind: 'end', contractId: contract.id, paymentIds: idsOf(linked) });
    expect(res.status).toBe(409);
  });

  it('end の置ける判定: 終わりを入れた期間が同じ対象の別契約と重なれば 409 で、終わりは書かない', async () => {
    today = '2026-06-01';
    const contract = await addContract();
    await addPayment('2026-01-10', { contractId: contract.id });
    await addPayment('2026-02-10', { contractId: contract.id });
    // 同じ対象の別契約（2026-02-01 から継続中）。旧契約 [2026-01-10, 2026-03-10) と重なる
    await addContract({ startedAt: new Date('2026-02-01T00:00:00.000Z'), source: 'manual' });
    const linked = await db.collectedPayment.findMany({ where: { contractId: contract.id } });

    const res = await post({ kind: 'end', contractId: contract.id, paymentIds: idsOf(linked) });

    expect(res.status).toBe(409);
    const row = await db.subscriptionContract.findUniqueOrThrow({ where: { id: contract.id } });
    expect(row.endedAt).toBeNull();
  });

  it('存在しない契約は 404', async () => {
    const p = await addPayment('2026-01-10');
    const res = await post({ kind: 'extend', contractId: 999999, paymentIds: [p.id] });
    expect(res.status).toBe(404);
  });
});

describe('POST /inbox/payments/import: 古い案・混入・ロールバック', () => {
  it('決済の集合が今の案と違えば 409（案が古い）', async () => {
    const ps = [await addPayment('2026-01-10'), await addPayment('2026-02-10')];
    const res = await post({ kind: 'new', paymentIds: [ps[0].id], target: { platformId } });
    expect(res.status).toBe(409);
    expect(res.body.error ?? res.body.message).toContain('案が古くなっています');
    expect(await db.subscriptionContract.count()).toBe(0);
  });

  it('skipped の決済や他の支払先の決済を混ぜると 409', async () => {
    const a = await addPayment('2026-01-10');
    const skipped = await addPayment('2026-02-10', { skippedAt: new Date() });
    const other = await addPayment('2026-02-10', { payeeExternalId: 'payee-2' });

    for (const extra of [skipped, other]) {
      const res = await post({
        kind: 'new',
        paymentIds: [a.id, extra.id],
        target: { platformId }
      });
      expect(res.status).toBe(409);
    }
    expect(await db.subscriptionContract.count()).toBe(0);
  });

  it('期間が重複する契約があれば 409 で、何も書かない（ロールバック）', async () => {
    await addContract({ startedAt: new Date('2025-12-01T00:00:00.000Z'), source: 'manual' });
    const ps = [await addPayment('2026-01-10'), await addPayment('2026-02-10')];

    const res = await post({ kind: 'new', paymentIds: idsOf(ps), target: { platformId } });

    expect(res.status).toBe(409);
    expect(await db.subscriptionContract.count()).toBe(1);
    const rows = await db.collectedPayment.findMany({ where: { id: { in: idsOf(ps) } } });
    expect(rows.every((p) => p.contractId === null)).toBe(true);
  });

  it('決済の id が存在しなければ 404、支払先に決済が無ければ 404', async () => {
    expect((await post({ kind: 'new', paymentIds: [999999], target: { platformId } })).status).toBe(
      404
    );
    const res = await request(app)
      .post('/api/inbox/payments/import')
      .send({
        platform: PLATFORM,
        payee: { externalId: 'nobody' },
        kind: 'new',
        paymentIds: [1],
        target: { platformId }
      });
    expect(res.status).toBe(404);
  });

  it('未登録のプラットフォームは 400、形が不正でも 400', async () => {
    const p = await addPayment('2026-01-10');
    const bad = await request(app)
      .post('/api/inbox/payments/import')
      .send({
        platform: '未登録',
        payee: { externalId: PAYEE },
        kind: 'new',
        paymentIds: [p.id],
        target: { platformId }
      });
    expect(bad.status).toBe(400);
    expect((await post({ kind: 'bogus', paymentIds: [p.id] })).status).toBe(400);
    expect((await post({ kind: 'new', paymentIds: [] })).status).toBe(400);
    expect(
      (await post({ kind: 'extend', contractId: 1, paymentIds: [p.id], target: { planId } })).status
    ).toBe(400);
  });
});

describe('POST /inbox/payments/import: 対応表・契約の削除', () => {
  it('creatorId があれば支払先の対応を upsert する（再度選べば付け替わる）', async () => {
    const other = await db.creator.create({ data: { name: '作家B' } });
    const a = await addPayment('2026-01-10');

    const first = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { platformId },
      creatorId
    });
    expect(first.status).toBe(200);
    const mapped = () =>
      db.collectedPayeeCreator.findUniqueOrThrow({
        where: { platformId_payeeExternalId: { platformId, payeeExternalId: PAYEE } }
      });
    expect((await mapped()).creatorId).toBe(creatorId);

    const b = await addPayment('2026-02-10');
    const second = await post({
      kind: 'extend',
      contractId: first.body.contractId,
      paymentIds: [b.id],
      creatorId: other.id
    });
    expect(second.status).toBe(200);
    expect((await mapped()).creatorId).toBe(other.id);
    expect(await db.collectedPayeeCreator.count()).toBe(1);
  });

  it('存在しない creatorId は 404 で、契約も作らない', async () => {
    const a = await addPayment('2026-01-10');
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { platformId },
      creatorId: 999999
    });
    expect(res.status).toBe(404);
    expect(await db.subscriptionContract.count()).toBe(0);
  });

  it('契約を消すと決済は未取り込みに戻る（SetNull）', async () => {
    const ps = [await addPayment('2026-01-10'), await addPayment('2026-02-10')];
    const res = await post({ kind: 'new', paymentIds: idsOf(ps), target: { platformId } });
    await db.subscriptionContract.delete({ where: { id: res.body.contractId } });
    const rows = await db.collectedPayment.findMany({ where: { id: { in: idsOf(ps) } } });
    expect(rows.every((p) => p.contractId === null)).toBe(true);
  });
});

describe('POST /inbox/payments/import: 受け皿のプラン一覧への反映', () => {
  const addWaitingPlan = () =>
    db.collectedPlan.create({
      data: {
        platformId,
        creatorExternalId: PAYEE,
        creatorName: '支払先A',
        planExternalId: 'plan-1',
        name: '待っていたプラン',
        fee: 800,
        currency: 'JPY',
        position: 0,
        lastSeenAt: new Date()
      }
    });

  it('クリエイターを覚えたら、受け皿で待っていたプランが結ばれる', async () => {
    const row = await addWaitingPlan();
    const a = await addPayment('2026-01-10');
    const res = await post({ kind: 'new', paymentIds: [a.id], target: { platformId }, creatorId });
    expect(res.status).toBe(200);

    const after = await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.planId).not.toBeNull();
    const plan = await db.subscriptionPlan.findUniqueOrThrow({
      where: { id: after.planId as number },
      select: { name: true, fee: true, currency: true, authorId: true }
    });
    expect({ ...plan, fee: plan.fee?.toNumber() }).toEqual({
      name: '待っていたプラン',
      fee: 800,
      currency: 'JPY',
      authorId: creatorId
    });
  });

  it('結んだ時点で、受け皿の画像が結んだプランのバナーになる', async () => {
    const row = await addWaitingPlan();
    const saved = await attachImage(row.id, 'plan-1');
    const a = await addPayment('2026-01-10');
    await post({ kind: 'new', paymentIds: [a.id], target: { platformId }, creatorId });
    const after = await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.bannerSourceHash).toBe(saved.sha256);
    const plan = await db.subscriptionPlan.findUniqueOrThrow({
      where: { id: after.planId as number }
    });
    expect(plan.bannerPath).toMatch(/^subscription-plans\/\d+\/banner-/);
  });

  it('反映が失敗したらバナーも写さない（取り込みは成功のまま）', async () => {
    const row = await addWaitingPlan();
    await attachImage(row.id, 'plan-1');
    const a = await addPayment('2026-01-10');
    reflection.failNext = true;
    const res = await post({ kind: 'new', paymentIds: [a.id], target: { platformId }, creatorId });
    expect(res.status).toBe(200);
    expect(
      (await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } })).bannerSourceHash
    ).toBeNull();
  });

  it('creatorId が無い取り込みでは反映しない', async () => {
    const row = await addWaitingPlan();
    const a = await addPayment('2026-01-10');
    await post({ kind: 'new', paymentIds: [a.id], target: { platformId } });
    expect((await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } })).planId).toBeNull();
  });

  it('反映が失敗しても取り込みは成功のまま（契約・決済の結び・対応表は残る）', async () => {
    await addWaitingPlan();
    const a = await addPayment('2026-01-10');
    reflection.failNext = true;
    const res = await post({ kind: 'new', paymentIds: [a.id], target: { platformId }, creatorId });
    expect(res.status).toBe(200);
    expect(res.body.linked).toBe(1);
    expect(await db.subscriptionContract.count()).toBe(1);
    expect(await db.collectedPayeeCreator.count()).toBe(1);
    expect((await db.collectedPlan.findFirstOrThrow()).planId).toBeNull();
  });
});

describe('POST /inbox/payments/import: サイトのプランを選んだ確定', () => {
  const addSite = (over: Record<string, unknown> = {}) =>
    db.collectedPlan.create({
      data: {
        platformId,
        creatorExternalId: PAYEE,
        creatorName: '支払先A',
        planExternalId: `plan-${(seq += 1)}`,
        name: 'サイトのプラン',
        fee: 800,
        currency: 'JPY',
        position: 0,
        lastSeenAt: new Date(),
        ...over
      }
    });
  const counts = async () => ({
    plans: await db.subscriptionPlan.count(),
    contracts: await db.subscriptionContract.count(),
    maps: await db.collectedPayeeCreator.count()
  });

  it('未登録の行を選ぶと同じ確定でプランが作られ、行・契約・対応表が結ばれる', async () => {
    const row = await addSite();
    const a = await addPayment('2026-01-10');
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { collectedPlanId: row.id },
      creatorId
    });
    expect(res.status).toBe(200);
    const after = await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.planId).not.toBeNull();
    const plan = await db.subscriptionPlan.findUniqueOrThrow({
      where: { id: after.planId as number },
      select: { name: true, fee: true, currency: true, tier: true, authorId: true }
    });
    expect({ ...plan, fee: plan.fee?.toNumber() }).toEqual({
      name: 'サイトのプラン',
      fee: 800,
      currency: 'JPY',
      tier: 1,
      authorId: creatorId
    });
    const contract = await db.subscriptionContract.findUniqueOrThrow({
      where: { id: res.body.contractId }
    });
    expect(contract.planId).toBe(after.planId);
    expect(await db.collectedPayeeCreator.count()).toBe(1);
  });

  it('サイトのプランを選んだ確定でも、結んだプランへ受け皿の画像がバナーとして写る', async () => {
    const row = await addSite();
    const saved = await attachImage(row.id, row.planExternalId);
    const a = await addPayment('2026-01-10');
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { collectedPlanId: row.id },
      creatorId
    });
    expect(res.status).toBe(200);
    const after = await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.bannerSourceHash).toBe(saved.sha256);
    expect(
      (await db.subscriptionPlan.findUniqueOrThrow({ where: { id: after.planId as number } }))
        .bannerPath
    ).toBeTruthy();
  });

  it('同じ名前の手で作ったプランがあれば作らずに結ぶ', async () => {
    const manual = await db.subscriptionPlan.create({
      data: { name: 'サイトのプラン', tier: 2, authorId: creatorId }
    });
    const row = await addSite();
    const a = await addPayment('2026-01-10');
    const before = await db.subscriptionPlan.count();
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { collectedPlanId: row.id },
      creatorId
    });
    expect(res.status).toBe(200);
    expect(await db.subscriptionPlan.count()).toBe(before);
    expect((await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } })).planId).toBe(
      manual.id
    );
  });

  it('既に結ばれた行ならそのプランを使い、増えない（続けて 2 回確定）', async () => {
    const row = await addSite();
    const a = await addPayment('2026-01-10');
    const target = { collectedPlanId: row.id };
    const r1 = await post({ kind: 'new', paymentIds: [a.id], target, creatorId });
    expect(r1.status).toBe(200);
    const plans = await db.subscriptionPlan.count();
    const bound = (await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } })).planId;
    // 2 枚目のカードが同じサイトのプランを指す状況を、契約と結びを戻して再現する
    await db.subscriptionContract.deleteMany();
    await db.collectedPayment.updateMany({ data: { contractId: null } });
    const r2 = await post({ kind: 'new', paymentIds: [a.id], target, creatorId });
    expect(r2.status).toBe(200);
    expect(await db.subscriptionPlan.count()).toBe(plans);
    expect((await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } })).planId).toBe(
      bound
    );
  });

  it('creatorId が無ければ 400 で何も書かない', async () => {
    const row = await addSite();
    const a = await addPayment('2026-01-10');
    const before = await counts();
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { collectedPlanId: row.id }
    });
    expect(res.status).toBe(400);
    expect(res.body.error ?? res.body.message).toContain('クリエイターを選んでください');
    expect(await counts()).toEqual(before);
  });

  it('別の支払先の行・別のプラットフォームの行・存在しない id は 404', async () => {
    const other = await db.platform.create({ data: { name: '別サイト' } });
    const a = await addPayment('2026-01-10');
    const otherPayee = await addSite({ creatorExternalId: 'payee-2' });
    const otherPlatform = await addSite({ platformId: other.id });
    for (const cid of [otherPayee.id, otherPlatform.id, 999999]) {
      const res = await post({
        kind: 'new',
        paymentIds: [a.id],
        target: { collectedPlanId: cid },
        creatorId
      });
      expect(res.status).toBe(404);
    }
    expect(await db.subscriptionContract.count()).toBe(0);
  });

  it('消えた行（goneAt あり）は 409', async () => {
    const row = await addSite({ goneAt: new Date() });
    const a = await addPayment('2026-01-10');
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { collectedPlanId: row.id },
      creatorId
    });
    expect(res.status).toBe(409);
    expect(await db.subscriptionContract.count()).toBe(0);
  });

  it('反映が失敗したら確定ごと失敗し、契約・対応表・プランのどれも残らない', async () => {
    const row = await addSite();
    const a = await addPayment('2026-01-10');
    const before = await counts();
    reflection.failNext = true;
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { collectedPlanId: row.id },
      creatorId
    });
    expect(res.status).toBe(500);
    expect(await counts()).toEqual(before);
  });

  it('名前の衝突で結べなければ 400 で全部ロールバックする', async () => {
    // 別のサイトのプランに結ばれた同名プランがあるので、この行は結べない
    const taken = await db.subscriptionPlan.create({
      data: { name: 'サイトのプラン', tier: 2, authorId: creatorId }
    });
    await addSite({ planId: taken.id, planExternalId: 'other', name: 'サイトのプラン' });
    const row = await addSite({ planExternalId: 'mine', name: 'サイトのプラン', fee: 900 });
    const a = await addPayment('2026-01-10');
    const before = await counts();
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { collectedPlanId: row.id },
      creatorId
    });
    expect(res.status).toBe(400);
    expect(res.body.error ?? res.body.message).toContain('サイトのプラン『サイトのプラン』');
    expect(await counts()).toEqual(before);
    expect((await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } })).planId).toBeNull();
  });

  it('期間が重なって 409 のときも、同じ反映で作られたプランまでロールバックする', async () => {
    const manual = await db.subscriptionPlan.create({
      data: { name: 'サイトのプラン', tier: 2, authorId: creatorId }
    });
    await addContract({ planId: manual.id, platformId: null, startedAt: new Date('2026-01-01') });
    const row = await addSite();
    // 反映が同時に作る別の行（ロールバックされなければプランが増える）
    const sibling = await addSite({ name: '別のプラン', planExternalId: 'sib' });
    const a = await addPayment('2026-01-10');
    const before = await counts();
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { collectedPlanId: row.id },
      creatorId
    });
    expect(res.status).toBe(409);
    expect(await counts()).toEqual(before);
    for (const r of [row, sibling]) {
      expect((await db.collectedPlan.findUniqueOrThrow({ where: { id: r.id } })).planId).toBeNull();
    }
  });

  it('planId と collectedPlanId の両方は 400', async () => {
    const row = await addSite();
    const a = await addPayment('2026-01-10');
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { planId, collectedPlanId: row.id },
      creatorId
    });
    expect(res.status).toBe(400);
  });
});

describe('POST /inbox/payments/import: 受け皿のプロフィールへの反映（§20）', () => {
  /** 受け皿にプロフィール（アイコン付き・リンク 1 件）を置く */
  async function addProfile() {
    const bytes = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 9, g: 0, b: 0 } }
    })
      .png()
      .toBuffer();
    const saved = await saveProfileImage(dataDir, platformId, PAYEE, 'icon', {
      bytes,
      format: 'png'
    });
    await db.collectedCreatorProfile.create({
      data: {
        platformId,
        creatorExternalId: PAYEE,
        name: '支払先A',
        links: JSON.stringify(['https://a.example/']),
        iconPath: saved.path,
        lastSeenAt: new Date()
      }
    });
  }
  const expectReflected = async () => {
    const c = await db.creator.findUniqueOrThrow({ where: { id: creatorId } });
    expect(c.iconPath).not.toBeNull();
    expect(await db.creatorLink.findMany({ where: { creatorId } })).toMatchObject([
      { url: 'https://a.example/', label: null, platformId: null }
    ]);
  };

  it('同じ人の別のサイトのアカウントにも、対応が付く', async () => {
    await addProfile();
    const profile = await db.collectedCreatorProfile.findFirstOrThrow();
    const { name: platformName } = await db.platform.findUniqueOrThrow({
      where: { id: platformId }
    });
    await db.collectedCreatorAccount.create({
      data: { profileId: profile.id, platformName, externalId: 'site-9', basis: 'site' }
    });
    const a = await addPayment('2026-01-10');
    await post({ kind: 'new', paymentIds: [a.id], target: { platformId }, creatorId });
    expect(
      await db.collectedPayeeCreator.findFirst({ where: { payeeExternalId: 'site-9' } })
    ).toMatchObject({ creatorId });
  });

  it('通常の確定: クリエイターの空のアイコンが埋まり、リンクが足される', async () => {
    await addProfile();
    const a = await addPayment('2026-01-10');
    const res = await post({ kind: 'new', paymentIds: [a.id], target: { platformId }, creatorId });
    expect(res.status).toBe(200);
    await expectReflected();
  });

  it('サイトのプランを選んだ確定でも反映される', async () => {
    await addProfile();
    const row = await db.collectedPlan.create({
      data: {
        platformId,
        creatorExternalId: PAYEE,
        creatorName: '支払先A',
        planExternalId: 'plan-x',
        name: 'サイトのプラン',
        fee: 800,
        currency: 'JPY',
        position: 0,
        lastSeenAt: new Date()
      }
    });
    const a = await addPayment('2026-01-10');
    const res = await post({
      kind: 'new',
      paymentIds: [a.id],
      target: { collectedPlanId: row.id },
      creatorId
    });
    expect(res.status).toBe(200);
    await expectReflected();
  });

  it('creatorId が無い取り込みでは反映しない', async () => {
    await addProfile();
    const a = await addPayment('2026-01-10');
    await post({ kind: 'new', paymentIds: [a.id], target: { platformId } });
    expect(await db.creatorLink.count()).toBe(0);
  });
});

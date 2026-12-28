// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { paymentsEnvelopeSchema, type PaymentsEnvelope } from './paymentsSchema';
import { savePayments } from './savePayments';

// platform / collectedPayment を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test185.db');

const PLATFORM = 'テスト支援サイト';
let platformId = 0;

function envelope(
  payments: Record<string, unknown>[] = [{}],
  over: Record<string, unknown> = {}
): PaymentsEnvelope {
  return paymentsEnvelopeSchema.parse({
    platform: PLATFORM,
    payments: payments.map((p, i) => ({
      paymentId: `PAY-${i + 1}`,
      paidAt: '2026-03-01T00:30:00+09:00',
      amount: 500,
      currency: 'JPY',
      payee: { externalId: 'creator-1', name: '支払先A' },
      ...p
    })),
    ...over
  });
}

const rowOf = (paymentId: string) =>
  db.collectedPayment.findUniqueOrThrow({
    where: { platformId_paymentId: { platformId, paymentId } }
  });

beforeEach(async () => {
  await db.collectedPayment.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.platform.deleteMany();
  platformId = (await db.platform.create({ data: { name: PLATFORM } })).id;
});

afterAll(async () => {
  await db.collectedPayment.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.platform.deleteMany();
  await db.$disconnect();
});

describe('savePayments', () => {
  it('新規は created で、値と決済日（送られたオフセットでの日付）が入る', async () => {
    const r = await savePayments(db, envelope([{ extra: { method: 'card' } }]));
    expect(r).toEqual({ received: 1, created: 1, updated: 0, unchanged: 0, kept: 0 });

    const row = await rowOf('PAY-1');
    expect(row).toMatchObject({
      paidDay: '2026-03-01',
      currency: 'JPY',
      payeeExternalId: 'creator-1',
      payeeName: '支払先A',
      contractId: null,
      skippedAt: null
    });
    expect(Number(row.amount)).toBe(500);
    expect(row.paidAt.toISOString()).toBe('2026-02-28T15:30:00.000Z');
    expect(JSON.parse(row.extra ?? 'null')).toEqual({ method: 'card' });
  });

  it('同じ内容の再投函は unchanged（receivedAt も動かさない）', async () => {
    await savePayments(db, envelope());
    const before = await rowOf('PAY-1');
    const r = await savePayments(db, envelope());
    expect(r).toEqual({ received: 1, created: 0, updated: 0, unchanged: 1, kept: 0 });
    expect((await rowOf('PAY-1')).receivedAt.getTime()).toBe(before.receivedAt.getTime());
  });

  it('値が変わった再投函は updated で後勝ちに上書きする', async () => {
    await savePayments(db, envelope());
    const r = await savePayments(
      db,
      envelope([{ amount: 700, payee: { externalId: 'creator-1', name: '改名後' } }])
    );
    expect(r).toMatchObject({ created: 0, updated: 1, unchanged: 0 });
    const row = await rowOf('PAY-1');
    expect(Number(row.amount)).toBe(700);
    expect(row.payeeName).toBe('改名後');
  });

  it('再投函しても contractId と skippedAt は残る。取り込み済みは値も書かず、印の付いた行は値を更新する', async () => {
    await savePayments(db, envelope([{}, {}]));
    const contractId = await makeContract();
    const skippedAt = new Date('2026-04-01T00:00:00.000Z');
    await db.collectedPayment.updateMany({ where: { paymentId: 'PAY-1' }, data: { contractId } });
    await db.collectedPayment.updateMany({ where: { paymentId: 'PAY-2' }, data: { skippedAt } });

    await savePayments(db, envelope([{ amount: 900 }, { amount: 900 }]));

    expect((await rowOf('PAY-1')).contractId).toBe(contractId);
    // 取り込み済み（契約の裏付け）は値が変わっていても書かない
    expect(Number((await rowOf('PAY-1')).amount)).toBe(500);
    // 取り込まない印の行は値を後勝ちで更新し、印は残す
    expect((await rowOf('PAY-2')).skippedAt?.toISOString()).toBe(skippedAt.toISOString());
    expect(Number((await rowOf('PAY-2')).amount)).toBe(900);
  });

  it('未登録の platform は仮登録（subscription）して受け、platformProvisional: true を返す', async () => {
    const r = await savePayments(db, envelope([{}], { platform: '未登録サイト' }));
    expect(r.created).toBe(1);
    expect(r.platformProvisional).toBe(true);
    const p = await db.platform.findUniqueOrThrow({ where: { name: '未登録サイト' } });
    expect(p).toMatchObject({
      provisional: true,
      sourceName: '未登録サイト',
      type: 'subscription'
    });
    expect(await db.collectedPayment.count({ where: { platformId: p.id } })).toBe(1);
    await db.collectedPayment.deleteMany({ where: { platformId: p.id } });
    await db.platform.delete({ where: { id: p.id } });
  });

  it('platformType が送られれば、その種別で仮登録する', async () => {
    await savePayments(
      db,
      envelope([{}], { platform: '種別つきサイト', platformType: 'social_media' })
    );
    const p = await db.platform.findUniqueOrThrow({ where: { name: '種別つきサイト' } });
    expect(p.type).toBe('social_media');
    await db.collectedPayment.deleteMany({ where: { platformId: p.id } });
    await db.platform.delete({ where: { id: p.id } });
  });

  it('登録済みなら platformProvisional のキーを出さない', async () => {
    expect(await savePayments(db, envelope())).not.toHaveProperty('platformProvisional');
  });

  it('未登録でも 0 件なら仮登録を作らない', async () => {
    const r = await savePayments(db, envelope([], { platform: '未登録サイト' }));
    expect(r.received).toBe(0);
    expect(await db.platform.count({ where: { name: '未登録サイト' } })).toBe(0);
  });

  it('platform は NFC で引く（NFD 入力でも取り逃がさない）', async () => {
    const r = await savePayments(db, envelope([{}], { platform: PLATFORM.normalize('NFD') }));
    expect(r.created).toBe(1);
  });

  it('0 件は何も書かずに received 0', async () => {
    const r = await savePayments(db, envelope([]));
    expect(r).toEqual({ received: 0, created: 0, updated: 0, unchanged: 0, kept: 0 });
  });

  it('新規・更新・据え置きが混ざる投函は件数をそれぞれ数える', async () => {
    await savePayments(db, envelope([{}, {}]));
    const r = await savePayments(db, envelope([{}, { amount: 1 }, {}, {}]));
    expect(r).toEqual({ received: 4, created: 2, updated: 1, unchanged: 1, kept: 0 });
  });
});

describe('savePayments — 取り込み済みの決済は書き換えない（kept）', () => {
  async function importedRow(): Promise<number> {
    const contractId = await makeContract();
    await savePayments(db, envelope());
    await db.collectedPayment.update({
      where: { platformId_paymentId: { platformId, paymentId: 'PAY-1' } },
      data: { contractId }
    });
    return contractId;
  }

  it('値が変わっていても何も書かず、kept に数える（契約の裏付けの決済を後から黙って変えない）', async () => {
    const contractId = await importedRow();
    const before = await rowOf('PAY-1');
    const r = await savePayments(
      db,
      envelope([
        {
          amount: 800,
          paidAt: '2026-03-05T00:30:00+09:00',
          payee: { externalId: 'creator-1', name: '改名' }
        }
      ])
    );
    expect(r).toEqual({ received: 1, created: 0, updated: 0, unchanged: 0, kept: 1 });
    const row = await rowOf('PAY-1');
    expect(Number(row.amount)).toBe(500);
    expect(row.paidDay).toBe(before.paidDay);
    expect(row.payeeName).toBe(before.payeeName);
    expect(row.contractId).toBe(contractId);
  });

  it('値が同じでも kept に数える（unchanged ではない）', async () => {
    await importedRow();
    const r = await savePayments(db, envelope());
    expect(r).toMatchObject({ unchanged: 0, kept: 1 });
  });

  it('未取り込みの行は後勝ちで更新する。取り込み済みと混ざる投函は件数をそれぞれ数える', async () => {
    await savePayments(db, envelope([{}, {}, {}]));
    const contractId = await makeContract();
    await db.collectedPayment.updateMany({ where: { paymentId: 'PAY-1' }, data: { contractId } });

    const r = await savePayments(db, envelope([{ amount: 800 }, { amount: 800 }, {}, {}]));

    expect(r).toEqual({ received: 4, created: 1, updated: 1, unchanged: 1, kept: 1 });
    expect(Number((await rowOf('PAY-1')).amount)).toBe(500);
    expect(Number((await rowOf('PAY-2')).amount)).toBe(800);
  });

  it('取り込まない印の行は、値が同じなら unchanged（kept ではない）', async () => {
    await savePayments(db, envelope());
    await db.collectedPayment.updateMany({
      where: { paymentId: 'PAY-1' },
      data: { skippedAt: new Date('2026-04-01T00:00:00.000Z') }
    });
    const r = await savePayments(db, envelope());
    expect(r).toMatchObject({ unchanged: 1, kept: 0 });
  });
});

/** 取り込み先の契約（プラットフォーム単位）。決済の contractId の参照先として 1 行作る */
async function makeContract(): Promise<number> {
  const c = await db.subscriptionContract.create({
    data: {
      platformId,
      amount: 500,
      currency: 'JPY',
      cycle: 'monthly',
      startedAt: new Date('2026-03-01T00:00:00.000Z')
    }
  });
  return c.id;
}

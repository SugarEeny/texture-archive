// @vitest-environment node
/**
 * 支払先ごとの案と契約の候補（`GET /inbox/payments/proposals` と、決済の集計（`GET /inbox/creators` 経由））の結合テスト。
 * 畳み方・案の分類そのものは純関数のテスト（foldPayments / planPaymentProposals）が持つ。
 * ここは「DB の状態が正しく純関数へ配線され、応答に載る」ことを見る。
 */
import { describe, it, expect, beforeEach, afterAll, afterEach, vi } from 'vitest';
import type { CreatorInboxItem } from '../helpers/inbox/creators/creatorInboxDtoTypes';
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
import { defaultAppSettings, writeAppSettings } from '../helpers/appSettings';
import type { ApiScope } from '../helpers/apiScopes';

// platform / creator / collectedPayment などを deleteMany するため専用 numbered DB を使う
const db = createTestDb('test187.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-proposals-'));

const PLATFORM = 'テスト支援サイト';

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
let seq = 0;

/** 決済を 1 行作る（paidDay は日付だけ渡す。オフセットは +09:00 固定） */
async function pay(
  payee: string,
  day: string,
  over: { amount?: number; contractId?: number; skipped?: boolean; payeeName?: string } = {}
) {
  seq += 1;
  return db.collectedPayment.create({
    data: {
      platformId,
      paymentId: `P-${seq}`,
      paidAt: new Date(`${day}T10:00:00+09:00`),
      paidDay: day,
      amount: over.amount ?? 500,
      currency: 'JPY',
      payeeExternalId: payee,
      payeeName: over.payeeName ?? `名前-${payee}`,
      contractId: over.contractId ?? null,
      skippedAt: over.skipped ? new Date('2026-01-01T00:00:00Z') : null
    }
  });
}

const contractOf = (over: Record<string, unknown> = {}) =>
  db.subscriptionContract.create({
    data: {
      platformId,
      amount: 500,
      currency: 'JPY',
      cycle: 'monthly',
      startedAt: new Date('2026-01-15T00:00:00.000Z'),
      ...over
    } as never
  });

async function clean() {
  await db.collectedPayment.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creatorAlias.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: PLATFORM } })).id;
  await writeAppSettings(dataDir, defaultAppSettings);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-20T03:00:00.000Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
});

/**
 * 旧 `GET /inbox/payments/payees` は撤去したので、同じ集計（payeeAggregates）を使う
 * `GET /inbox/creators` の決済の要約を、旧一覧の形に写して見る（集計の規則の回帰を守るため）。
 */
const getPayees = async (a = app) => {
  const res = await request(a).get('/api/inbox/creators');
  if (res.status !== 200) return { status: res.status, body: { items: [] as never[] } };
  const items = (res.body.items as CreatorInboxItem[]).flatMap((i) =>
    i.payments === null
      ? []
      : [
          {
            platformId: i.platformId,
            platform: i.platform,
            payeeExternalId: i.externalId,
            payeeName: i.name,
            ...i.payments,
            creator: i.creator,
            match: i.match
          }
        ]
  );
  return { status: 200, body: { items } };
};
const getProposals = (payee: string, platform = PLATFORM, a = app) =>
  request(a).get('/api/inbox/payments/proposals').query({ platform, payee });

describe('決済の集計（GET /api/inbox/creators の payments）', () => {
  it('支払先ごとに表示名（最新の決済の名前）・未取り込み / 取り込み済み件数・最新の決済日を返す', async () => {
    const contract = await contractOf();
    await pay('a', '2026-01-15', { payeeName: '旧名', contractId: contract.id });
    await pay('a', '2026-02-15', { payeeName: '新名' });
    await pay('a', '2026-03-15', { payeeName: '新名', skipped: true });

    const res = await getPayees();
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({
      platform: PLATFORM,
      payeeExternalId: 'a',
      payeeName: '新名',
      pendingCount: 1,
      importedCount: 1,
      latestPaidDay: '2026-03-15'
    });
  });

  it('並びは未取り込みのある方が先、次に最新の決済日の降順（未取り込み 0 の支払先も返す）', async () => {
    const contract = await contractOf();
    await pay('imported-only', '2026-03-15', { contractId: contract.id });
    await pay('old-pending', '2026-01-10');
    await pay('new-pending', '2026-03-01');

    const res = await getPayees();
    expect(res.body.items.map((i: { payeeExternalId: string }) => i.payeeExternalId)).toEqual([
      'new-pending',
      'old-pending',
      'imported-only'
    ]);
    expect(res.body.items[2].pendingCount).toBe(0);
  });

  it('クリエイターは 覚えた対応表 > 名前（本名）> 別名 > null の順で決まり、どちらで決まったかを match で返す', async () => {
    const remembered = await db.creator.create({ data: { name: '覚えた人' } });
    const byName = await db.creator.create({ data: { name: '本名の人' } });
    const byAlias = await db.creator.create({
      data: { name: '別の本名', aliases: { create: { name: '別名の人' } } }
    });
    // 名前でも引けるが、覚えた対応が優先される
    await db.creator.create({ data: { name: '覚えた支払先の表示名' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'p-remembered', creatorId: remembered.id }
    });
    await pay('p-remembered', '2026-03-01', { payeeName: '覚えた支払先の表示名' });
    await pay('p-name', '2026-03-02', { payeeName: '本名の人' });
    await pay('p-alias', '2026-03-03', { payeeName: '別名の人' });
    await pay('p-none', '2026-03-04', { payeeName: '誰でもない' });

    const res = await getPayees();
    const by = Object.fromEntries(
      res.body.items.map((i: { payeeExternalId: string }) => [i.payeeExternalId, i])
    );
    expect(by['p-remembered']).toMatchObject({
      match: 'remembered',
      creator: { id: remembered.id, name: '覚えた人' }
    });
    expect(by['p-name']).toMatchObject({ match: 'name', creator: { id: byName.id } });
    expect(by['p-alias']).toMatchObject({
      match: 'name',
      creator: { id: byAlias.id, name: '別の本名' }
    });
    expect(by['p-none']).toMatchObject({ match: null, creator: null });
  });
});

describe('GET /api/inbox/payments/proposals', () => {
  it('取り込み済みが無い連続する決済は new の案（今日より前に閉じなければ継続中）', async () => {
    await pay('n', '2026-01-15');
    await pay('n', '2026-02-15');
    await pay('n', '2026-03-15');

    const res = await getProposals('n');
    expect(res.status).toBe(200);
    expect(res.body.today).toBe('2026-03-20');
    expect(res.body.payments).toHaveLength(3);
    expect(res.body.payments[0]).toMatchObject({ amount: 500, currency: 'JPY', skipped: false });
    expect(res.body.proposals).toHaveLength(1);
    expect(res.body.proposals[0]).toMatchObject({
      kind: 'new',
      cycle: 'monthly',
      startedAt: '2026-01-15',
      endedAt: null,
      amount: 500
    });
    expect(res.body.proposals[0].paymentIds).toHaveLength(3);
  });

  it('一部が契約に取り込み済みなら extend（契約の現在の値も返す）', async () => {
    const contract = await contractOf();
    await pay('e', '2026-01-15', { contractId: contract.id });
    await pay('e', '2026-02-15', { contractId: contract.id });
    const fresh = await pay('e', '2026-03-15');

    const res = await getProposals('e');
    expect(res.body.proposals).toHaveLength(1);
    expect(res.body.proposals[0]).toMatchObject({
      kind: 'extend',
      contractId: contract.id,
      paymentIds: [fresh.id]
    });
    expect(res.body.contracts).toEqual([
      expect.objectContaining({
        id: contract.id,
        cycle: 'monthly',
        startedAt: '2026-01-15',
        endedAt: null,
        amount: 500,
        currency: 'JPY'
      })
    ]);
  });

  it('決済が止まった継続中の契約は end の案', async () => {
    const contract = await contractOf({ startedAt: new Date('2025-10-15T00:00:00.000Z') });
    await pay('d', '2025-10-15', { contractId: contract.id });
    await pay('d', '2025-11-15', { contractId: contract.id });

    const res = await getProposals('d');
    expect(res.body.proposals).toEqual([
      expect.objectContaining({ kind: 'end', contractId: contract.id, endedAt: '2025-12-14' })
    ]);
  });

  it('skipped の決済は案に出さない（取り込み済みも含めて畳んだ後に除く）', async () => {
    await pay('s', '2026-03-15', { skipped: true });
    const res = await getProposals('s');
    expect(res.body.proposals).toEqual([]);
    expect(res.body.payments).toHaveLength(1);
  });

  it('today は統計設定のタイムゾーンの暦日に従う', async () => {
    // 2026-03-31T16:00Z は UTC では 03-31、JST（+540）では 04-01
    await pay('t', '2026-03-01');
    vi.setSystemTime(new Date('2026-03-31T16:00:00.000Z'));

    await writeAppSettings(dataDir, {
      ...defaultAppSettings,
      stats: { ...defaultAppSettings.stats, tzOffsetMinutes: 0 }
    });
    const utc = await getProposals('t');
    expect(utc.body.today).toBe('2026-03-31');
    expect(utc.body.proposals[0]).toMatchObject({ kind: 'new', endedAt: null });

    await writeAppSettings(dataDir, {
      ...defaultAppSettings,
      stats: { ...defaultAppSettings.stats, tzOffsetMinutes: 540 }
    });
    const jst = await getProposals('t');
    expect(jst.body.today).toBe('2026-04-01');
    // 期間の最後の日 03-31 が今日（04-01）より前なので終了扱い
    expect(jst.body.proposals[0]).toMatchObject({ kind: 'new', endedAt: '2026-03-31' });
  });

  it('プランの候補: クリエイターが決まれば結びつくプランだけ。現行 → tier → 名前 → id の順で、契約の額を重複なしで返す', async () => {
    const creator = await db.creator.create({ data: { name: 'プラン持ち' } });
    const other = await db.creator.create({ data: { name: '無関係' } });
    const plain = await db.subscriptionPlan.create({
      data: { name: 'A-無印', tier: 1, authorId: creator.id }
    });
    const matched = await db.subscriptionPlan.create({
      data: { name: 'B-一致', tier: 2, authorId: creator.id }
    });
    await db.subscriptionPlan.create({ data: { name: 'C-他人', tier: 1, authorId: other.id } });
    await contractOf({ planId: matched.id, platformId: null, amount: 500 });
    await contractOf({ planId: plain.id, platformId: null, amount: 300 });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'pl', creatorId: creator.id }
    });
    await pay('pl', '2026-03-15', { amount: 500 });

    const res = await getProposals('pl');
    expect(res.body.creator).toMatchObject({ id: creator.id });
    expect(res.body.match).toBe('remembered');
    expect(res.body.plans.map((p: { name: string }) => p.name)).toEqual(['A-無印', 'B-一致']);
    expect(res.body.plans[0]).toMatchObject({
      authorId: creator.id,
      contractAmounts: [{ amount: 300, currency: 'JPY' }]
    });
    expect(res.body.plans[1].contractAmounts).toEqual([{ amount: 500, currency: 'JPY' }]);
    expect(res.body.plans[0]).not.toHaveProperty('amountMatch');
  });

  it('クリエイターが決まらなければプランは全件', async () => {
    const creator = await db.creator.create({ data: { name: '誰か' } });
    await db.subscriptionPlan.create({ data: { name: 'X', tier: 1, authorId: creator.id } });
    await pay('nomatch', '2026-03-15', { payeeName: '一致しない名前' });
    const res = await getProposals('nomatch');
    expect(res.body.creator).toBeNull();
    expect(res.body.plans.map((p: { name: string }) => p.name)).toEqual(['X']);
  });

  it('未登録の platform は 400、payee の指定が無ければ 400', async () => {
    expect((await getProposals('x', '未登録')).status).toBe(400);
    expect(
      (await request(app).get('/api/inbox/payments/proposals').query({ platform: PLATFORM })).status
    ).toBe(400);
  });

  it('決済が無い支払先は空の案を返す', async () => {
    const res = await getProposals('nobody');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ payments: [], proposals: [], contracts: [] });
  });
});

describe('GET /api/inbox/payments/proposals: 請求の区切り（monthEnd）', () => {
  beforeEach(async () => {
    await db.platform.update({ where: { id: platformId }, data: { billingPeriod: 'monthEnd' } });
  });

  it('new の案の endedAt は最後の決済の月の月末（rolling なら 3/14）', async () => {
    await pay('m', '2026-01-15');
    await pay('m', '2026-02-15');

    const res = await getProposals('m');
    expect(res.body.proposals).toEqual([
      expect.objectContaining({ kind: 'new', startedAt: '2026-01-15', endedAt: '2026-02-28' })
    ]);
  });

  it('支払先の一覧でも方式が効く（月末で止まった契約は end が出る）', async () => {
    const contract = await contractOf({ startedAt: new Date('2026-01-15T00:00:00.000Z') });
    await pay('l', '2026-01-15', { contractId: contract.id });
    await pay('l', '2026-02-15', { contractId: contract.id });

    const res = await getPayees();
    expect(res.body.items[0].open.end).toBe(1);
  });

  it('確定済みの契約（取り込み済み・終了日あり）の値は案づくりで変わらない', async () => {
    const contract = await contractOf({ endedAt: new Date('2026-03-14T00:00:00.000Z') });
    await pay('c', '2026-01-15', { contractId: contract.id });
    await pay('c', '2026-02-15', { contractId: contract.id });

    const res = await getProposals('c');
    expect(res.body.proposals).toEqual([]);
    const after = await db.subscriptionContract.findUnique({ where: { id: contract.id } });
    expect(after?.endedAt?.toISOString()).toBe('2026-03-14T00:00:00.000Z');
  });
});

describe('GET /api/inbox/payments/proposals: collectedPlans（届いたサイトのプラン）', () => {
  const addRow = (over: Record<string, unknown>) => {
    seq += 1;
    return db.collectedPlan.create({
      data: {
        platformId,
        creatorExternalId: 'cp-payee',
        creatorName: '作家',
        planExternalId: `cp-${seq}`,
        name: 'プラン',
        fee: 500,
        currency: 'JPY',
        position: 0,
        lastSeenAt: new Date(),
        ...over
      } as never
    });
  };

  it('その支払先（同じプラットフォーム）の行だけを、項目つきで返す', async () => {
    const other = await db.platform.create({ data: { name: '別サイト' } });
    const author = await db.creator.create({ data: { name: '結び先の作者' } });
    const plan = await db.subscriptionPlan.create({
      data: { name: '結び先', tier: 1, authorId: author.id }
    });
    const row = await addRow({
      name: '標準',
      fee: 800,
      description: '説明',
      adult: true,
      supporting: true,
      planId: plan.id
    });
    await addRow({ creatorExternalId: 'someone-else' });
    await addRow({ platformId: other.id });

    const res = await getProposals('cp-payee');
    expect(res.status).toBe(200);
    expect(res.body.collectedPlans).toEqual([
      {
        id: row.id,
        name: '標準',
        fee: 800,
        currency: 'JPY',
        description: '説明',
        adult: true,
        supporting: true,
        gone: false,
        planId: plan.id,
        imageUrl: null
      }
    ]);
  });

  it('受け皿の画像があれば imageUrl に配信口の URL（版つき）を返す', async () => {
    const hash = 'ab'.repeat(32);
    const row = await addRow({ imagePath: '.inbox/plans/x/a-b.png', imageHash: hash });
    const res = await getProposals('cp-payee');
    expect(res.body.collectedPlans[0].imageUrl).toBe(
      `/api/inbox/plans/${row.id}/image?v=${hash.slice(0, 12)}`
    );
  });

  it('消えていない行を position 順 → 消えた行（position 順）に並べる。未送信の項目は null', async () => {
    await addRow({ name: 'gone-0', position: 0, goneAt: new Date() });
    await addRow({ name: 'live-2', position: 2 });
    await addRow({ name: 'gone-1', position: 1, goneAt: new Date() });
    await addRow({ name: 'live-1', position: 1 });

    const res = await getProposals('cp-payee');
    const rows = res.body.collectedPlans as { name: string; gone: boolean; adult: unknown }[];
    expect(rows.map((r) => r.name)).toEqual(['live-1', 'live-2', 'gone-0', 'gone-1']);
    expect(rows.map((r) => r.gone)).toEqual([false, false, true, true]);
    expect(rows[0]).toMatchObject({ adult: null, description: null, planId: null });
  });

  it('行が無ければ空配列（決済が無い支払先でも）', async () => {
    const res = await getProposals('nobody');
    expect(res.body.collectedPlans).toEqual([]);
  });
});

describe('スコープ', () => {
  it('money:read のキーは両方読め、inbox:write のキーは 403', async () => {
    const reader = buildApp({ scopes: ['money:read'] });
    expect((await getPayees(reader)).status).toBe(200);
    expect((await getProposals('x', PLATFORM, reader)).status).toBe(200);

    const writer = buildApp({ scopes: ['inbox:write'] });
    expect((await getPayees(writer)).status).toBe(403);
    expect((await getProposals('x', PLATFORM, writer)).status).toBe(403);
  });

  it('admin 以外の Cookie セッションは 403', async () => {
    expect((await getPayees(buildApp({ role: 'user' }))).status).toBe(403);
  });
});

describe('クリエイターの候補（名前・別名）と選び直し', () => {
  async function twoByNameAndAlias() {
    const byName = await db.creator.create({
      data: { name: '同じ名前', distinguishingText: '漫画家' }
    });
    const byAlias = await db.creator.create({
      data: { name: '別の本名', aliases: { create: { name: '同じ名前' } } }
    });
    return { byName, byAlias };
  }

  it('候補が 2 件（本名一致・別名一致）なら creator / match は null で、候補だけ本名一致を先に返す', async () => {
    const { byName, byAlias } = await twoByNameAndAlias();
    await pay('dup', '2026-03-15', { payeeName: '同じ名前' });

    const proposals = await getProposals('dup');
    expect(proposals.body.creator).toBeNull();
    expect(proposals.body.match).toBeNull();
    expect(proposals.body.creatorCandidates).toEqual([
      { id: byName.id, name: '同じ名前', distinguishingText: '漫画家', via: 'name' },
      { id: byAlias.id, name: '別の本名', distinguishingText: null, via: 'alias' }
    ]);

    // payees も同じ規則（2 件以上は null）
    const payees = await getPayees();
    expect(payees.body.items[0]).toMatchObject({ creator: null, match: null });
  });

  it('候補がちょうど 1 件なら creator（match=name）にもなる', async () => {
    const only = await db.creator.create({ data: { name: '一人だけ' } });
    await pay('one', '2026-03-15', { payeeName: '一人だけ' });
    const res = await getProposals('one');
    expect(res.body.creator).toEqual({ id: only.id, name: '一人だけ' });
    expect(res.body.match).toBe('name');
    expect(res.body.creatorCandidates).toHaveLength(1);
  });

  it('覚えた対応があれば、候補が 2 件でもそれが creator（remembered）。候補は名前の一致を返し続ける', async () => {
    const { byName } = await twoByNameAndAlias();
    const chosen = await db.creator.create({ data: { name: '選んだ人' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'dup', creatorId: chosen.id }
    });
    await pay('dup', '2026-03-15', { payeeName: '同じ名前' });

    const res = await getProposals('dup');
    expect(res.body.creator).toEqual({ id: chosen.id, name: '選んだ人' });
    expect(res.body.match).toBe('remembered');
    expect(res.body.creatorCandidates.map((c: { id: number }) => c.id)).toContain(byName.id);
  });

  it('候補が無ければ空配列', async () => {
    await pay('none', '2026-03-15', { payeeName: '誰でもない' });
    const res = await getProposals('none');
    expect(res.body.creatorCandidates).toEqual([]);
  });

  it('?creatorId= で候補プランをそのクリエイターに差し替える。応答の creator は解決した値のまま', async () => {
    const resolved = await db.creator.create({ data: { name: '解決される人' } });
    const picked = await db.creator.create({ data: { name: '選び直した人' } });
    await db.subscriptionPlan.create({ data: { name: '解決側', tier: 1, authorId: resolved.id } });
    await db.subscriptionPlan.create({ data: { name: '選択側', tier: 1, authorId: picked.id } });
    await pay('sw', '2026-03-15', { payeeName: '解決される人' });

    const res = await request(app)
      .get('/api/inbox/payments/proposals')
      .query({ platform: PLATFORM, payee: 'sw', creatorId: String(picked.id) });

    expect(res.status).toBe(200);
    expect(res.body.plans.map((p: { name: string }) => p.name)).toEqual(['選択側']);
    expect(res.body.creator).toMatchObject({ id: resolved.id });
    expect(res.body.match).toBe('name');
  });

  it('存在しない creatorId は 404、数値でなければ 400', async () => {
    await pay('sw', '2026-03-15');
    const get = (creatorId: string) =>
      request(app)
        .get('/api/inbox/payments/proposals')
        .query({ platform: PLATFORM, payee: 'sw', creatorId });
    expect((await get('999999')).status).toBe(404);
    expect((await get('abc')).status).toBe(400);
  });
});

describe('プランごとの契約額と契約の表示名', () => {
  it('contractAmounts は契約の額・通貨を重複なしで返す', async () => {
    const creator = await db.creator.create({ data: { name: '額の人' } });
    const plan = await db.subscriptionPlan.create({
      data: { name: '標準', tier: 1, authorId: creator.id }
    });
    await contractOf({ planId: plan.id, platformId: null, amount: 500 });
    await contractOf({
      planId: plan.id,
      platformId: null,
      amount: 500,
      startedAt: new Date('2025-01-01T00:00:00.000Z'),
      endedAt: new Date('2025-06-01T00:00:00.000Z')
    });
    await contractOf({
      planId: plan.id,
      platformId: null,
      amount: 1000,
      startedAt: new Date('2024-01-01T00:00:00.000Z'),
      endedAt: new Date('2024-06-01T00:00:00.000Z')
    });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'amt', creatorId: creator.id }
    });
    await pay('amt', '2026-03-15');

    const res = await getProposals('amt');
    const amounts = res.body.plans[0].contractAmounts as { amount: number; currency: string }[];
    expect([...amounts].sort((a, b) => a.amount - b.amount)).toEqual([
      { amount: 500, currency: 'JPY' },
      { amount: 1000, currency: 'JPY' }
    ]);
  });

  it('プランの月額・通貨と、結んだ採録プランの支援中かどうかを返す（結びが無ければ supporting は false）', async () => {
    const creator = await db.creator.create({ data: { name: '月額の人' } });
    const withFee = await db.subscriptionPlan.create({
      data: { name: 'A-月額あり', tier: 1, authorId: creator.id, fee: 500, currency: 'JPY' }
    });
    await db.subscriptionPlan.create({
      data: { name: 'B-月額なし', tier: 2, authorId: creator.id }
    });
    await db.collectedPlan.create({
      data: {
        platformId,
        creatorExternalId: 'fee',
        creatorName: '月額の人',
        planExternalId: 'p1',
        name: 'A',
        fee: 500,
        currency: 'JPY',
        supporting: true,
        position: 0,
        lastSeenAt: new Date(),
        planId: withFee.id
      }
    });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'fee', creatorId: creator.id }
    });
    await pay('fee', '2026-03-15');

    const res = await getProposals('fee');
    expect(res.body.plans[0]).toMatchObject({ fee: 500, currency: 'JPY', supporting: true });
    expect(res.body.plans[1]).toMatchObject({ fee: null, currency: null, supporting: false });
  });

  it('contracts の各要素に表示名（プラン契約は「クリエイター / プラン」、プラットフォーム契約は名前）', async () => {
    const creator = await db.creator.create({ data: { name: '表示の人' } });
    const plan = await db.subscriptionPlan.create({
      data: { name: '標準', tier: 1, authorId: creator.id }
    });
    const planContract = await contractOf({ planId: plan.id, platformId: null });
    const platformContract = await contractOf({
      startedAt: new Date('2025-01-01T00:00:00.000Z'),
      endedAt: new Date('2025-02-01T00:00:00.000Z')
    });
    await pay('lbl', '2026-01-15', { contractId: planContract.id });
    await pay('lbl', '2025-01-15', { contractId: platformContract.id });

    const res = await getProposals('lbl');
    const labels = Object.fromEntries(
      res.body.contracts.map((c: { id: number; label: string }) => [c.id, c.label])
    );
    expect(labels[planContract.id]).toBe('表示の人 / 標準');
    expect(labels[platformContract.id]).toBe(PLATFORM);
  });
});

describe('決済の集計: open（未処理の案の件数）', () => {
  const day = (d: string) => new Date(`${d}T00:00:00.000Z`);

  it('new / extend / review / end の件数を支払先ごとに返す（今日は 2026-03-20）', async () => {
    // new: 未取り込みだけ
    await pay('p-new', '2026-01-10');
    await pay('p-new', '2026-02-10');
    // extend: 取り込み済みの契約に、未取り込みが続く
    const extend = await contractOf({ startedAt: day('2026-01-10') });
    await pay('p-extend', '2026-01-10', { contractId: extend.id });
    await pay('p-extend', '2026-02-10', { contractId: extend.id });
    await pay('p-extend', '2026-03-10');
    // review: 複数の契約にまたがる期間（契約は終了済みにして end の案を出さない。
    // 2 つ目は別のプラットフォームに置き、同じ対象の期間重複にならないようにする）
    const other = await db.platform.create({ data: { name: '別サイト' } });
    const a = await contractOf({ startedAt: day('2026-01-10'), endedAt: day('2026-12-01') });
    const b = await contractOf({
      platformId: other.id,
      startedAt: day('2026-02-10'),
      endedAt: day('2026-12-01')
    });
    await pay('p-review', '2026-01-10', { contractId: a.id });
    await pay('p-review', '2026-02-10', { contractId: b.id });
    await pay('p-review', '2026-03-10');
    // end: 継続中の契約で、最後の決済から算出した終わり（03-10）が今日以前
    const stopped = await contractOf({ startedAt: day('2026-01-10') });
    await pay('p-end', '2026-01-10', { contractId: stopped.id });
    await pay('p-end', '2026-02-10', { contractId: stopped.id });

    const res = await getPayees();
    const by = Object.fromEntries(
      res.body.items.map((i: { payeeExternalId: string; open: unknown }) => [
        i.payeeExternalId,
        i.open
      ])
    );
    expect(by['p-new']).toEqual({ new: 1, extend: 0, review: 0, end: 0 });
    expect(by['p-extend']).toEqual({ new: 0, extend: 1, review: 0, end: 0 });
    expect(by['p-review']).toEqual({ new: 0, extend: 0, review: 1, end: 0 });
    expect(by['p-end']).toEqual({ new: 0, extend: 0, review: 0, end: 1 });
  });

  it('2 契約にまたがる期間の未取り込みが「取り込まない」だけになったら、review は 0 になる', async () => {
    const other = await db.platform.create({ data: { name: '別サイト2' } });
    const a = await contractOf({ startedAt: day('2026-01-15'), endedAt: day('2026-12-01') });
    const b = await contractOf({
      platformId: other.id,
      startedAt: day('2026-03-15'),
      endedAt: day('2026-12-01')
    });
    await pay('p-d', '2026-01-15', { contractId: a.id });
    await pay('p-d', '2026-02-15', { skipped: true });
    await pay('p-d', '2026-03-15', { contractId: b.id });

    const res = await getPayees();
    expect(res.body.items[0].open).toEqual({ new: 0, extend: 0, review: 0, end: 0 });
    // 案の一覧にも出ない
    const proposals = await getProposals('p-d');
    expect(proposals.body.proposals).toEqual([]);
  });

  it('end だけ残った支払先（未取り込み 0）も返り、案の無い支払先より先に並ぶ', async () => {
    const stopped = await contractOf({ startedAt: day('2026-01-10') });
    await pay('p-end', '2026-01-10', { contractId: stopped.id });
    await pay('p-end', '2026-02-10', { contractId: stopped.id });
    // 案が無い支払先（契約は先の日付まで有効）。最新の決済日はこちらの方が新しい
    const quietPlatform = await db.platform.create({ data: { name: '静かなサイト' } });
    const quiet = await contractOf({
      platformId: quietPlatform.id,
      startedAt: day('2026-03-01'),
      endedAt: day('2026-12-01')
    });
    seq += 1;
    await db.collectedPayment.create({
      data: {
        platformId: quietPlatform.id,
        paymentId: `P-${seq}`,
        paidAt: new Date('2026-03-19T10:00:00+09:00'),
        paidDay: '2026-03-19',
        amount: 500,
        currency: 'JPY',
        payeeExternalId: 'p-quiet',
        payeeName: '静かな人',
        contractId: quiet.id
      }
    });

    const res = await getPayees();
    expect(res.body.items.map((i: { payeeExternalId: string }) => i.payeeExternalId)).toEqual([
      'p-end',
      'p-quiet'
    ]);
    expect(res.body.items[0]).toMatchObject({
      pendingCount: 0,
      open: { new: 0, extend: 0, review: 0, end: 1 }
    });
    expect(res.body.items[1].open).toEqual({ new: 0, extend: 0, review: 0, end: 0 });
  });

  it('skipped の決済だけの支払先は案が無い（open はすべて 0）', async () => {
    await pay('p-skip', '2026-03-10', { skipped: true });
    const res = await getPayees();
    expect(res.body.items[0].open).toEqual({ new: 0, extend: 0, review: 0, end: 0 });
  });

  it('支払先が増えても、決済と契約を引く findMany は 1 回ずつ（支払先ごとに引かない）', async () => {
    for (const id of ['a', 'b', 'c', 'd', 'e']) await pay(id, '2026-03-01');
    const counts = { payments: 0, contracts: 0 };
    const payments = db.collectedPayment as { findMany: unknown };
    const contracts = db.subscriptionContract as { findMany: unknown };
    const origPayments = payments.findMany as (...a: unknown[]) => unknown;
    const origContracts = contracts.findMany as (...a: unknown[]) => unknown;
    payments.findMany = (...a: unknown[]) => {
      counts.payments += 1;
      return origPayments.apply(db.collectedPayment, a);
    };
    contracts.findMany = (...a: unknown[]) => {
      counts.contracts += 1;
      return origContracts.apply(db.subscriptionContract, a);
    };
    try {
      await getPayees();
    } finally {
      payments.findMany = origPayments;
      contracts.findMany = origContracts;
    }
    expect(counts).toEqual({ payments: 1, contracts: 1 });
  });

  it('支払先が増えても、クリエイターの対応（覚えた対応・本名・別名）を引く回数は増えない', async () => {
    for (const id of ['a', 'b', 'c', 'd', 'e'])
      await pay(id, '2026-03-01', { payeeName: `名前${id}` });
    const counts = { remembered: 0, byName: 0, byAlias: 0 };
    const spied = [
      [db.collectedPayeeCreator, 'remembered'],
      [db.creator, 'byName'],
      [db.creatorAlias, 'byAlias']
    ] as const;
    const originals = spied.map(([delegate, key]) => {
      const d = delegate as unknown as Record<string, (...a: unknown[]) => unknown>;
      const saved = { findMany: d.findMany, findUnique: d.findUnique };
      for (const method of ['findMany', 'findUnique'] as const) {
        const orig = saved[method];
        if (!orig) continue;
        d[method] = (...a: unknown[]) => {
          counts[key] += 1;
          return orig.apply(delegate, a);
        };
      }
      return [d, saved] as const;
    });
    try {
      await getPayees();
    } finally {
      for (const [d, saved] of originals) Object.assign(d, saved);
    }
    // 同じ名前の人がいないときだけ、似た名前を探すために全員の名前をもう 1 回読む
    expect(counts).toEqual({ remembered: 1, byName: 2, byAlias: 2 });
  });

  it('まとめて引いても決め方は 1 件ずつと同じ（覚えた対応 / 名前で一致 / 候補 2 件は未選択 / 無し）', async () => {
    const only = await db.creator.create({ data: { name: '一人だけ' } });
    await db.creator.create({ data: { name: '同じ名前' } });
    await db.creator.create({
      data: { name: '別の本名', aliases: { create: { name: '同じ名前' } } }
    });
    const chosen = await db.creator.create({ data: { name: '選んだ人' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'p-rem', creatorId: chosen.id }
    });
    await pay('p-rem', '2026-03-01', { payeeName: '同じ名前' });
    await pay('p-one', '2026-03-02', { payeeName: '一人だけ' });
    await pay('p-dup', '2026-03-03', { payeeName: '同じ名前' });
    await pay('p-none', '2026-03-04', { payeeName: '誰でもない' });

    const res = await getPayees();
    const byId = Object.fromEntries(
      res.body.items.map((i: { payeeExternalId: string; creator: unknown; match: unknown }) => [
        i.payeeExternalId,
        { creator: i.creator, match: i.match }
      ])
    );
    expect(byId['p-rem']).toEqual({
      creator: { id: chosen.id, name: '選んだ人' },
      match: 'remembered'
    });
    expect(byId['p-one']).toEqual({ creator: { id: only.id, name: '一人だけ' }, match: 'name' });
    expect(byId['p-dup']).toEqual({ creator: null, match: null });
    expect(byId['p-none']).toEqual({ creator: null, match: null });
  });
});

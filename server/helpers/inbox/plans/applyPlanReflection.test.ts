// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { toAmount } from '../../stats/moneyAmount';
import { applyPlanReflection } from './applyPlanReflection';

// platform / creator / subscriptionPlan / collectedPlan を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test197.db');

let platformId = 0;
let platform2Id = 0;
let creatorId = 0;
let otherCreatorId = 0;

async function clean() {
  await db.collectedPlan.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.platform.deleteMany();
  await db.creator.deleteMany();
}

beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: 'サイトA' } })).id;
  platform2Id = (await db.platform.create({ data: { name: 'サイトB' } })).id;
  creatorId = (await db.creator.create({ data: { name: '作者' } })).id;
  otherCreatorId = (await db.creator.create({ data: { name: '別の作者' } })).id;
  await db.collectedPayeeCreator.create({
    data: { platformId, payeeExternalId: 'c1', creatorId }
  });
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
});

function row(planExternalId: string, over: Record<string, unknown> = {}) {
  return db.collectedPlan.create({
    data: {
      platformId,
      creatorExternalId: 'c1',
      creatorName: '作者',
      planExternalId,
      name: `プラン-${planExternalId}`,
      fee: 500,
      currency: 'JPY',
      position: 0,
      lastSeenAt: new Date(),
      ...over
    }
  });
}

const apply = (id = creatorId) => db.$transaction((tx) => applyPlanReflection(tx, id));

/** fee / currency は全体 omit で既定では取れないので select で読む（select 漏れの検出も兼ねる） */
const plansOf = async (authorId = creatorId) =>
  (
    await db.subscriptionPlan.findMany({
      where: { authorId },
      select: {
        id: true,
        name: true,
        fee: true,
        currency: true,
        tier: true,
        archivedAt: true,
        description: true,
        collectedPlan: { select: { id: true } }
      },
      orderBy: { id: 'asc' }
    })
  ).map((p) => ({ ...p, fee: toAmount(p.fee) }));

describe('applyPlanReflection', () => {
  it('対応するクリエイターのプランを作り、行へ結ぶ。月額と通貨まで入る', async () => {
    const a = await row('a', { fee: 300, position: 0 });
    const b = await row('b', { fee: 900, currency: 'USD', position: 1 });
    const r = await apply();
    expect(r).toMatchObject({ created: 2, updated: 0, bound: 0 });

    const plans = await plansOf();
    expect(plans).toHaveLength(2);
    const byName = new Map(plans.map((p) => [p.name, p]));
    expect(byName.get('プラン-b')).toMatchObject({ fee: 900, currency: 'USD', tier: 1 });
    expect(byName.get('プラン-a')).toMatchObject({ fee: 300, currency: 'JPY', tier: 2 });
    expect(byName.get('プラン-a')?.collectedPlan?.id).toBe(a.id);
    expect(byName.get('プラン-b')?.collectedPlan?.id).toBe(b.id);
  });

  it('対応表に無い支払先の行は触らない。対応が 1 件も無いクリエイターは何もしない', async () => {
    await row('a', { creatorExternalId: 'unmapped' });
    expect(await apply()).toMatchObject({ created: 0, updated: 0, bound: 0 });
    expect(await apply(otherCreatorId)).toMatchObject({ created: 0 });
    expect(await plansOf()).toEqual([]);
  });

  it('複数プラットフォームの支払先をまたいで反映する', async () => {
    await db.collectedPayeeCreator.create({
      data: { platformId: platform2Id, payeeExternalId: 'c9', creatorId }
    });
    await row('a');
    await row('z', { platformId: platform2Id, creatorExternalId: 'c9', fee: 100 });
    await apply();
    expect((await plansOf()).map((p) => p.name).sort()).toEqual(['プラン-a', 'プラン-z']);
  });

  it('名前の合う既存プランへ結び、月額（null だった）と廃止・順位をサイトに合わせる', async () => {
    const existing = await db.subscriptionPlan.create({
      data: { name: 'プラン-a', tier: 9, authorId: creatorId, archivedAt: new Date() }
    });
    const r = await row('a', { fee: 700 });
    expect(await apply()).toMatchObject({ created: 0, updated: 1, bound: 1 });

    const [p] = await plansOf();
    expect(p).toMatchObject({ id: existing.id, fee: 700, currency: 'JPY', tier: 1 });
    expect(p.archivedAt).toBeNull();
    expect(p.collectedPlan?.id).toBe(r.id);
  });

  it('消えた行は廃止し、一度も結ばれていなければ廃止済みで作る', async () => {
    const gone = new Date('2026-09-20T00:00:00Z');
    await row('a', { fee: 900 });
    await row('g', { fee: 300, goneAt: gone });
    await apply();
    const byName = new Map((await plansOf()).map((p) => [p.name, p]));
    expect(byName.get('プラン-g')?.archivedAt).toEqual(gone);
    expect(byName.get('プラン-g')).toMatchObject({ fee: 300, tier: 2 });
    expect(byName.get('プラン-a')?.archivedAt).toBeNull();
  });

  it('結んだプランの作者が別人に変わった行は、このクリエイターのプランへ結び直す', async () => {
    const foreign = await db.subscriptionPlan.create({
      data: { name: 'プラン-a', tier: 1, authorId: otherCreatorId }
    });
    const r = await row('a', { planId: foreign.id, bannerSourceHash: 'old' });
    await apply();
    const after = await db.collectedPlan.findUniqueOrThrow({ where: { id: r.id } });
    expect(after.planId).not.toBe(foreign.id);
    expect(after.bannerSourceHash).toBeNull();
    expect((await plansOf()).map((p) => p.id)).toEqual([after.planId]);
    expect(await plansOf(otherCreatorId)).toHaveLength(1);
  });

  it('改名が衝突する行は名前だけ見送り、月額は上書きする', async () => {
    const mine = await db.subscriptionPlan.create({
      data: { name: '旧', tier: 1, authorId: creatorId, fee: 100, currency: 'JPY' }
    });
    await db.subscriptionPlan.create({ data: { name: 'プラン-a', tier: 2, authorId: creatorId } });
    await row('a', { planId: mine.id, fee: 800 });
    const r = await apply();
    expect(r.renameSkipped).toEqual([{ externalId: 'a', name: 'プラン-a' }]);
    const p = (await plansOf()).find((x) => x.id === mine.id);
    expect(p).toMatchObject({ name: '旧', fee: 800 });
  });

  it('同じ入力で 2 回目は何も変わらない（作る・更新・結ぶが 0）', async () => {
    await row('a', { fee: 900 });
    await row('g', { fee: 300, goneAt: new Date('2026-09-20T00:00:00Z') });
    await apply();
    const before = await plansOf();
    expect(await apply()).toMatchObject({ created: 0, updated: 0, bound: 0 });
    expect(await plansOf()).toEqual(before);
  });

  it('手で作った結ばれていないプランの tier は触らない', async () => {
    const manual = await db.subscriptionPlan.create({
      data: { name: '手', tier: 5, authorId: creatorId }
    });
    await row('a');
    await apply();
    expect((await plansOf()).find((p) => p.id === manual.id)?.tier).toBe(5);
  });

  it('説明文が作成・更新で列に入り、2 回目は書き込み 0', async () => {
    await row('a', { description: ' 新規の説明 ' });
    const existing = await db.subscriptionPlan.create({
      data: { name: 'プラン-b', tier: 5, authorId: creatorId, description: '旧' }
    });
    await row('b', { description: '更新後', fee: 100 });
    await row('c', { description: null });
    expect(await apply()).toMatchObject({ created: 2, updated: 1, bound: 1 });
    const byName = new Map((await plansOf()).map((p) => [p.name, p]));
    expect(byName.get('プラン-a')?.description).toBe('新規の説明');
    expect(byName.get('プラン-b')).toMatchObject({ id: existing.id, description: '更新後' });
    expect(byName.get('プラン-c')?.description).toBeNull();
    expect(await apply()).toMatchObject({ created: 0, updated: 0, bound: 0 });
  });
});

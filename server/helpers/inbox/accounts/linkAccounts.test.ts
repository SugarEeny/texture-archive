// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { linkAccounts, reflectLinkedAccounts } from './linkAccounts';
import { loadCreatorHints } from './loadCreatorHints';

// platform / creator / 受け皿を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test296.db');

let fan = 0;
let pix = 0;
const now = new Date('2026-12-01T00:00:00Z');

async function cleanDb() {
  await db.collectedPlan.deleteMany();
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

const creator = async (name: string) => (await db.creator.create({ data: { name } })).id;
const map = (platformId: number, payeeExternalId: string, creatorId: number) =>
  db.collectedPayeeCreator.create({ data: { platformId, payeeExternalId, creatorId } });
const profile = (
  platformId: number,
  creatorExternalId: string,
  accounts: [platformName: string, externalId: string, basis: 'site' | 'link'][],
  links: string[] = []
) =>
  db.collectedCreatorProfile.create({
    data: {
      platformId,
      creatorExternalId,
      name: '作者',
      links: JSON.stringify(links),
      lastSeenAt: now,
      accounts: {
        create: accounts.map(([platformName, externalId, basis]) => ({
          platformName,
          externalId,
          basis
        }))
      }
    }
  });
const mappings = async () =>
  (await db.collectedPayeeCreator.findMany({ orderBy: { id: 'asc' } })).map((m) => [
    m.platformId,
    m.payeeExternalId,
    m.creatorId
  ]);

beforeEach(async () => {
  await cleanDb();
  fan = (await db.platform.create({ data: { name: 'サブスクA' } })).id;
  pix = (
    await db.platform.create({
      data: { name: 'SNSB', aliases: { create: { name: 'えすえぬえす' } } }
    })
  ).id;
});
afterAll(async () => {
  await cleanDb();
  await db.$disconnect();
});

describe('linkAccounts', () => {
  it('サイト自身が示す同一なら、相手のクリエイターに付ける（サイトは別名でも引く）', async () => {
    const id = await creator('みずたま');
    await map(pix, '100', id);
    await profile(fan, 'mizu', [['えすえぬえす', '100', 'site']]);

    expect(await linkAccounts(db)).toEqual([
      { platformId: fan, externalId: 'mizu', creatorId: id }
    ]);
    expect(await mappings()).toEqual([
      [pix, '100', id],
      [fan, 'mizu', id]
    ]);
    expect(await linkAccounts(db)).toEqual([]);
  });

  it('片方だけのリンク・まだ無いサイトのアカウントでは付けない', async () => {
    const id = await creator('みずたま');
    await map(pix, '100', id);
    await profile(fan, 'mizu', [
      ['SNSB', '100', 'link'],
      ['まだ無いサイト', '1', 'site']
    ]);
    expect(await linkAccounts(db)).toEqual([]);
  });

  it('人が決めた対応は、手がかりと食い違っても変えない', async () => {
    const a = await creator('みずたま');
    const b = await creator('別の人');
    await map(pix, '100', a);
    await map(fan, 'mizu', b);
    await profile(fan, 'mizu', [['SNSB', '100', 'site']]);
    expect(await linkAccounts(db)).toEqual([]);
    expect(await mappings()).toEqual([
      [pix, '100', a],
      [fan, 'mizu', b]
    ]);
  });
});

describe('reflectLinkedAccounts', () => {
  it('待っていたプランとプロフィールを、付いたクリエイターへ反映する', async () => {
    const id = await creator('みずたま');
    await map(pix, '100', id);
    await profile(fan, 'mizu', [['SNSB', '100', 'site']], ['https://example.com/mizu']);
    await db.collectedPlan.create({
      data: {
        platformId: fan,
        creatorExternalId: 'mizu',
        creatorName: 'みずたま',
        planExternalId: 'p1',
        name: '応援プラン',
        fee: 500,
        currency: 'JPY',
        position: 0,
        lastSeenAt: now
      }
    });

    await reflectLinkedAccounts(db, '/nonexistent', await linkAccounts(db));
    expect(await db.creatorLink.findMany({ select: { creatorId: true, url: true } })).toEqual([
      { creatorId: id, url: 'https://example.com/mizu' }
    ]);
    expect(await db.subscriptionPlan.findMany({ select: { authorId: true, name: true } })).toEqual([
      { authorId: id, name: '応援プラン' }
    ]);
  });
});

describe('loadCreatorHints', () => {
  it('アカウントが数千件あっても、DB の変数の上限に当たらない', async () => {
    const id = await creator('みずたま');
    await db.creatorLink.create({ data: { creatorId: id, url: 'https://example.com/mizu' } });
    await profile(fan, 'mizu', [], ['https://example.com/mizu']);
    const accounts = Array.from({ length: 40_000 }, (_, i) => ({
      platformId: fan,
      externalId: i === 0 ? 'mizu' : `other-${i}`
    }));
    expect([...(await loadCreatorHints(db, accounts)).values()]).toEqual([
      [{ creatorId: id, via: 'link' }]
    ]);
  });
});

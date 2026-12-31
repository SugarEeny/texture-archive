// @vitest-environment node
/**
 * フォルダからの取り込みで入れた仮の題名と「不明」を、後から届いた採録の一括反映で置き換える。
 * 人が直した値・ほかの作品は、これまでどおり既定モードでは変えない。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { attachContentDetails, type ContentDetailsInput } from '../contents/createContent';
import { createDb } from '../prismaClient';
import { buildApplyPlan } from './applyPlan';
import { ALL_FIELDS } from './applyPlanTypes';
import { applyRow } from './applyRow';

const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test292.db')}`);

let platformId: number;
let scanId: number;

const UNKNOWN_PUBLISHER = { purchase: { publisher: { name: '不明' } } };
const PROVISIONAL = { title: '98765702', ownerUnknown: true };

/** フォルダから仮の値で登録した作品と、後から届いた採録 */
async function seed(
  details: ContentDetailsInput,
  payload: Record<string, unknown>,
  provisional: object | null = PROVISIONAL
) {
  const content = await db.content.create({
    data: { title: '98765702', contentTypeId: 'image', platformId, externalId: '98765702' }
  });
  await attachContentDetails(db, content.id, details);
  await db.folderImportItem.create({
    data: {
      scanId,
      sourcePath: 'a',
      unitKey: '98765702',
      searchText: '',
      fileCount: 1,
      totalBytes: 1,
      manifestHash: '',
      parsed: '{}',
      matchKind: 'waiting',
      state: 'done',
      contentId: content.id,
      provisional: provisional === null ? null : JSON.stringify(provisional)
    }
  });
  const collected = await db.collectedMetadata.create({
    data: {
      platformId,
      externalId: '98765702',
      url: 'https://example.test/98765702',
      payload: JSON.stringify({ creators: [], tagNames: [], ...payload }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-12-29T00:00:00.000Z')
    }
  });
  return { contentId: content.id, collectedId: collected.id };
}

async function plan(collectedId: number, fields = ALL_FIELDS) {
  const [row] = await buildApplyPlan(db, {
    ids: [collectedId],
    options: { fields, overwrite: false }
  });
  return row;
}
const apply = async (collectedId: number) =>
  applyRow(db, '/nonexistent', (await plan(collectedId)).write);
const load = (id: number) =>
  db.content.findUniqueOrThrow({
    where: { id },
    include: {
      contentPurchase: { include: { publisher: true, author: true } },
      contentSubscription: { include: { author: true } },
      contentSocialMedia: { include: { author: true } },
      contentCreatorAssignments: { include: { creator: true } }
    }
  });
const creditsOf = (content: Awaited<ReturnType<typeof load>>) =>
  content.contentCreatorAssignments.map((a) => `${a.creatorTypeId}:${a.creator.name}`).sort();

beforeEach(async () => {
  await db.folderImportScan.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.creator.deleteMany();
  await db.publisher.deleteMany();
  await db.platform.deleteMany();
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '著者' },
    update: {}
  });
  platformId = (await db.platform.create({ data: { name: 'サイトA', type: 'purchase' } })).id;
  scanId = (
    await db.folderImportScan.create({
      data: {
        rootPath: 'a',
        contentTypeId: 'image',
        route: 'purchase',
        unit: 'id',
        status: 'ready'
      }
    })
  ).id;
});
afterAll(() => db.$disconnect());

describe('仮の値の置き換え', () => {
  it('仮の題名と「不明」のサークルを置き換え、置き換え前の値を計画に出す。2 回目は何もしない', async () => {
    const { contentId, collectedId } = await seed(UNKNOWN_PUBLISHER, {
      title: '雨上がりの停車場',
      publisher: '月灯り工房'
    });
    expect((await plan(collectedId)).plan.changes).toEqual(
      expect.arrayContaining([
        { key: 'title', value: '雨上がりの停車場', replaces: true, before: '98765702' },
        { key: 'publisher', value: '月灯り工房', replaces: true, before: '不明' }
      ])
    );
    await apply(collectedId);
    const content = await load(contentId);
    expect(content.title).toBe('雨上がりの停車場');
    expect(content.contentPurchase?.publisher?.name).toBe('月灯り工房');
    expect((await plan(collectedId)).plan.changes).toEqual([]);
  });

  it('購入でサークルの無い採録なら、作者を持ち主にする', async () => {
    const { contentId, collectedId } = await seed(UNKNOWN_PUBLISHER, {
      title: 't',
      primaryCreator: '青野'
    });
    await apply(collectedId);
    const { contentPurchase, ...content } = await load(contentId);
    expect([contentPurchase?.publisher, contentPurchase?.author?.name]).toEqual([null, '青野']);
    expect(creditsOf({ ...content, contentPurchase })).toEqual(['author:青野']);
  });

  it.each(['subscription', 'socialMedia'] as const)(
    '%s の「不明」の作者を置き換え、「不明」のクレジットは残さない',
    async (route) => {
      const { contentId, collectedId } = await seed(
        { [route]: { authorName: '不明' } },
        { title: 't', primaryCreator: '青野' }
      );
      await apply(collectedId);
      const content = await load(contentId);
      const author = (content.contentSubscription ?? content.contentSocialMedia)?.author;
      expect(author?.name).toBe('青野');
      expect(creditsOf(content)).toEqual(['author:青野']);
    }
  );

  it('人が直した題名と持ち主は変えない', async () => {
    const { contentId, collectedId } = await seed(
      { purchase: { publisher: { name: '自分で直したサークル' } } },
      { title: '雨上がりの停車場', publisher: '月灯り工房' }
    );
    await db.content.update({ where: { id: contentId }, data: { title: '自分で直した題名' } });
    const { changes } = (await plan(collectedId)).plan;
    expect(changes.map((c) => c.key)).not.toContain('title');
    expect(changes.map((c) => c.key)).not.toContain('publisher');
  });

  it('フォルダからの取り込みで仮の値を入れていない作品は、「不明」でも変えない', async () => {
    const { collectedId } = await seed(
      UNKNOWN_PUBLISHER,
      { title: '雨上がりの停車場', publisher: '月灯り工房' },
      null
    );
    const keys = (await plan(collectedId)).plan.changes.map((c) => c.key);
    expect(keys).not.toContain('title');
    expect(keys).not.toContain('publisher');
  });

  it('反映の画面で外した項目は置き換えない', async () => {
    const { collectedId } = await seed(UNKNOWN_PUBLISHER, { title: 't', publisher: '月灯り工房' });
    const fields = { ...ALL_FIELDS, title: false, publisher: false };
    const keys = (await plan(collectedId, fields)).plan.changes.map((c) => c.key);
    expect(keys).not.toContain('title');
    expect(keys).not.toContain('publisher');
  });

  it('同じ名前の作者が 2 人いれば、持ち主は変えずに理由を出す（題名は置き換える）', async () => {
    await db.creator.createMany({
      data: [
        { name: '青野', distinguishingText: 'A' },
        { name: '青野', distinguishingText: 'B' }
      ]
    });
    const { contentId, collectedId } = await seed(UNKNOWN_PUBLISHER, {
      title: '雨上がりの停車場',
      primaryCreator: '青野'
    });
    expect((await plan(collectedId)).plan.notes.join()).toContain(
      '同じ名前の作者が 2 人以上います'
    );
    // 持ち主を反映の対象から外しているなら、理由も出さない
    const withoutOwner = await plan(collectedId, { ...ALL_FIELDS, publisher: false });
    expect(withoutOwner.plan.notes).toEqual([]);

    await apply(collectedId);
    const content = await load(contentId);
    expect(content.title).toBe('雨上がりの停車場');
    expect(content.contentPurchase?.publisher?.name).toBe('不明');
  });
});

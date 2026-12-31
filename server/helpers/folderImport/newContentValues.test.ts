// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { valuesFromCollected, valuesWithoutCollected } from './newContentValues';

// 採録・作者・プラットフォームを無条件 deleteMany するため専用 numbered DB（test289）
const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test289.db')}`);
let siteId: number;

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
  await db.publisher.deleteMany();
  await db.platform.deleteMany();
  for (const id of ['adult', 'all']) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
  siteId = (await db.platform.create({ data: { name: 'サイト', type: 'purchase' } })).id;
});
afterAll(async () => {
  await db.$disconnect();
});

const settings = (over: object = {}) => ({
  contentTypeId: 'manga',
  route: 'purchase' as const,
  platformId: siteId,
  fallbackRatingId: null,
  ...over
});
const collect = async (payload: object) =>
  (
    await db.collectedMetadata.create({
      data: {
        platformId: siteId,
        externalId: '100',
        title: 't',
        url: 'https://example.com/works/100',
        payload: JSON.stringify(payload),
        moduleVersion: 1,
        collectedAt: new Date()
      }
    })
  ).id;

describe('valuesFromCollected', () => {
  it('作品形式は走査の設定、題名・ID・URL は採録から決める', async () => {
    const id = await collect({
      title: '星屑の図書館',
      publisher: '月灯り工房',
      workFormat: '動画'
    });
    const values = await valuesFromCollected(db, id, settings());
    expect(values.data).toMatchObject({
      title: '星屑の図書館',
      contentTypeId: 'manga',
      platformId: siteId,
      externalId: '100',
      url: 'https://example.com/works/100'
    });
    expect(values.details).toEqual({ purchase: { publisher: { id: null, name: '月灯り工房' } } });
    expect(values.provisional).toBeNull();
    // 引くだけで、マスタは作らない（作るのは作品と同じトランザクションの中）
    expect(await db.publisher.count()).toBe(0);
  });

  it('購入の持ち主は、サークルが無ければ代表の作者', async () => {
    const author = await db.creator.create({ data: { name: '青野' } });
    const id = await collect({ title: 't', primaryCreator: '青野' });
    expect((await valuesFromCollected(db, id, settings())).details).toEqual({
      purchase: { author: { id: author.id, name: '青野' } }
    });
  });

  it('定期購読は作者と、必要な支援額を満たすプラン', async () => {
    const author = await db.creator.create({ data: { name: '青野' } });
    const plan = await db.subscriptionPlan.create({
      data: { name: '500円プラン', tier: 1, authorId: author.id, fee: 500, currency: 'JPY' }
    });
    const id = await collect({
      title: 't',
      primaryCreator: '青野',
      publisher: '月灯り工房',
      requiredFee: { amount: 500, currency: 'JPY' }
    });
    expect(
      (await valuesFromCollected(db, id, settings({ route: 'subscription' }))).details
    ).toEqual({
      subscription: { authorId: author.id, authorName: '青野', planId: plan.id }
    });
    expect(
      (await valuesFromCollected(db, id, settings({ route: 'social_media' }))).details
    ).toEqual({ socialMedia: { authorId: author.id, authorName: '青野' } });
  });

  // 先頭の 1 人に決めると、別人の作品になっても気付けない
  it('同じ名前の作者が 2 人以上いれば、決めずに止める', async () => {
    await db.creator.create({ data: { name: '青野' } });
    await db.creator.create({ data: { name: '青野' } });
    const id = await collect({ title: 't', primaryCreator: '青野' });
    await expect(valuesFromCollected(db, id, settings())).rejects.toThrow(/同じ名前/);
  });

  it('採録に持ち主が無ければ「不明」にして、仮の値の印を残す', async () => {
    const id = await collect({ title: 't' });
    const purchase = await valuesFromCollected(db, id, settings());
    expect(purchase.details).toEqual({ purchase: { publisher: { name: '不明' } } });
    expect(purchase.provisional).toEqual({ title: null, ownerUnknown: true });
    const social = await valuesFromCollected(db, id, settings({ route: 'social_media' }));
    expect(social.details).toEqual({ socialMedia: { authorName: '不明' } });
  });

  it('題名の無い採録・消えた採録からは作らない', async () => {
    const id = await collect({ publisher: '月灯り工房' });
    await expect(valuesFromCollected(db, id, settings())).rejects.toThrow(/題名/);
    await expect(valuesFromCollected(db, 999999, settings())).rejects.toThrow(/見つかりません/);
  });

  it('レーティングは採録の対応表、引けなければ走査の設定', async () => {
    await db.siteTermAlias.create({
      data: { platformId: siteId, kind: 'ageRating', sourceTerm: '成人向け', targetId: 'adult' }
    });
    const base = { publisher: '月灯り工房', title: 't' };
    const known = await collect({ ...base, ageRating: '成人向け' });
    const fallback = settings({ fallbackRatingId: 'all' });
    expect((await valuesFromCollected(db, known, fallback)).data.maturityRatingId).toBe('adult');
    await db.collectedMetadata.deleteMany();
    const unknown = await collect({ ...base, ageRating: '知らない区分' });
    expect((await valuesFromCollected(db, unknown, fallback)).data.maturityRatingId).toBe('all');
    expect((await valuesFromCollected(db, unknown, settings())).data.maturityRatingId).toBeNull();
  });
});

describe('valuesWithoutCollected', () => {
  const item = (over: object = {}) => ({
    name: '98765432',
    externalId: '98765432',
    parsedTitle: null,
    newTitle: null,
    newOwner: JSON.stringify({ kind: 'unknown' }),
    ...over
  });

  it('ID はあるが題名の無いものは、ID を仮の題名にする', () => {
    const values = valuesWithoutCollected(item(), settings({ fallbackRatingId: 'adult' }));
    expect(values.data).toEqual({
      title: '98765432',
      contentTypeId: 'manga',
      platformId: siteId,
      externalId: '98765432',
      maturityRatingId: 'adult'
    });
    expect(values.details).toEqual({ purchase: { publisher: { name: '不明' } } });
    expect(values.provisional).toEqual({ title: '98765432', ownerUnknown: true });
  });

  // 人が決めた値は、後から採録が届いても置き換えない
  it('人が付けた題名・持ち主は、仮の値にしない', () => {
    const owner = { kind: 'author', id: 3, name: '青野' };
    const values = valuesWithoutCollected(
      item({ newTitle: '夜空', newOwner: JSON.stringify(owner) }),
      settings()
    );
    expect(values.data.title).toBe('夜空');
    expect(values.details).toEqual({ purchase: { author: { id: 3, name: '青野' } } });
    expect(values.provisional).toBeNull();
  });

  it('名前から読んだ題名は仮の値。定期購読・SNS の持ち主は作者', () => {
    const owner = JSON.stringify({ kind: 'author', id: null, name: '青野' });
    const read = item({ externalId: null, parsedTitle: '夜空', newOwner: owner });
    const values = valuesWithoutCollected(read, settings({ route: 'subscription' }));
    expect(values.data).toMatchObject({ title: '夜空', externalId: null });
    expect(values.details).toEqual({
      subscription: { authorId: null, authorName: '青野', planId: null }
    });
    expect(values.provisional).toEqual({ title: '夜空', ownerUnknown: false });
  });
});

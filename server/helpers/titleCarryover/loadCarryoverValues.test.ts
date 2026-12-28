// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { loadCarryoverValues } from './loadCarryoverValues';
import type { AccessScope } from '../contentScope';

const db = createTestDb('test97.db');

const PREFIX = '__carryover_values_test__';
const UNRESTRICTED: AccessScope = {
  userId: 'u',
  isAdmin: true,
  allowedMaturityIds: null,
  allowUnrated: true
};

async function seedMasters(): Promise<void> {
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'マンガ' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'all' },
    create: { id: 'all', name: '全年齢' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '作者' },
    update: {}
  });
}

async function cleanup(): Promise<void> {
  await db.content.deleteMany({ where: { title: { startsWith: PREFIX } } });
  await db.publisher.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await db.creator.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await db.platform.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(seedMasters);
beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  await db.$disconnect();
});

describe('loadCarryoverValues', () => {
  it('買い切り作品は publisher が入り author は null になる', async () => {
    const platform = await db.platform.create({
      data: { name: `${PREFIX}DMM`, type: 'purchase' }
    });
    const publisher = await db.publisher.create({ data: { name: `${PREFIX}KADOKAWA` } });
    const content = await db.content.create({
      data: {
        title: `${PREFIX}作品A`,
        contentTypeId: 'manga',
        platformId: platform.id,
        contentPurchase: { create: { publisherId: publisher.id } }
      }
    });

    const values = await loadCarryoverValues(db, [content.id], UNRESTRICTED);

    expect(values.get(content.id)?.publisher).toEqual({
      id: publisher.id,
      name: `${PREFIX}KADOKAWA`
    });
    expect(values.get(content.id)?.author).toBeNull();
  });

  it('作者から買った作品は author が入り publisher は null になる', async () => {
    const author = await db.creator.create({ data: { name: `${PREFIX}購入の作者` } });
    const content = await db.content.create({
      data: {
        title: `${PREFIX}作品P`,
        contentTypeId: 'manga',
        contentPurchase: { create: { authorId: author.id } }
      }
    });

    const values = await loadCarryoverValues(db, [content.id], UNRESTRICTED);

    expect(values.get(content.id)?.author).toEqual({ id: author.id, name: `${PREFIX}購入の作者` });
    expect(values.get(content.id)?.publisher).toBeNull();
  });

  it('定期購読作品は author が入り publisher は null になる', async () => {
    const author = await db.creator.create({ data: { name: `${PREFIX}九井諒子` } });
    const content = await db.content.create({
      data: {
        title: `${PREFIX}作品B`,
        contentTypeId: 'manga',
        contentSubscription: { create: { authorId: author.id } }
      }
    });

    const values = await loadCarryoverValues(db, [content.id], UNRESTRICTED);

    expect(values.get(content.id)?.author).toEqual({ id: author.id, name: `${PREFIX}九井諒子` });
    expect(values.get(content.id)?.publisher).toBeNull();
  });

  it('クレジット・タグ・シリーズ・プラットフォームを引き継げる形で返す', async () => {
    const platform = await db.platform.create({
      data: { name: `${PREFIX}Fanza`, type: 'purchase' }
    });
    const publisher = await db.publisher.create({ data: { name: `${PREFIX}出版` } });
    const creator = await db.creator.create({ data: { name: `${PREFIX}作画担当` } });
    const parentTag = await db.tag.create({ data: { title: `${PREFIX}親タグ` } });
    const tag = await db.tag.create({
      data: { title: `${PREFIX}子タグ`, primaryParentId: parentTag.id }
    });
    const series = await db.series.create({ data: { title: `${PREFIX}シリーズX` } });
    const content = await db.content.create({
      data: {
        title: `${PREFIX}作品C`,
        contentTypeId: 'manga',
        maturityRatingId: 'all',
        platformId: platform.id,
        seriesId: series.id,
        contentPurchase: { create: { publisherId: publisher.id } },
        contentCreatorAssignments: {
          create: [{ creatorId: creator.id, creatorTypeId: 'author' }]
        },
        contentTagAssignments: { create: [{ tagId: tag.id }] }
      }
    });

    const values = await loadCarryoverValues(db, [content.id], UNRESTRICTED);
    const got = values.get(content.id);

    expect(got?.creators).toEqual([
      { id: creator.id, name: `${PREFIX}作画担当`, roleId: 'author' }
    ]);
    expect(got?.tags).toEqual([
      { id: tag.id, name: `${PREFIX}子タグ`, primaryParentTitle: `${PREFIX}親タグ` }
    ]);
    expect(got?.seriesName).toBe(`${PREFIX}シリーズX`);
    expect(got?.platform).toEqual({ id: platform.id, type: 'purchase' });
    expect(got?.contentTypeId).toBe('manga');
    expect(got?.maturityRatingId).toBe('all');

    await db.tag.deleteMany({ where: { title: { startsWith: PREFIX } } });
    await db.series.deleteMany({ where: { title: { startsWith: PREFIX } } });
  });

  it('視聴制限で見えない作品は結果に入らない', async () => {
    await db.maturityRating.upsert({
      where: { id: 'r18' },
      create: { id: 'r18', name: 'R18' },
      update: {}
    });
    const visible = await db.content.create({
      data: { title: `${PREFIX}全年齢`, contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    const hidden = await db.content.create({
      data: { title: `${PREFIX}成人向け`, contentTypeId: 'manga', maturityRatingId: 'r18' }
    });

    const restricted: AccessScope = {
      userId: 'u',
      isAdmin: false,
      allowedMaturityIds: ['all'],
      allowUnrated: true
    };
    const values = await loadCarryoverValues(db, [visible.id, hidden.id], restricted);

    expect(values.has(visible.id)).toBe(true);
    expect(values.has(hidden.id)).toBe(false);
  });

  it('id が空なら DB を引かずに空 Map を返す', async () => {
    expect((await loadCarryoverValues(db, [], UNRESTRICTED)).size).toBe(0);
  });
});

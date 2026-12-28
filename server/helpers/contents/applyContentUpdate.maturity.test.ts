// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { applyContentUpdate } from './applyContentUpdate';

// content を無条件 deleteMany するため専用 numbered DB を使う
const db = createTestDb('test234.db');

beforeEach(async () => {
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['article', '記事']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  for (const id of ['r-all', 'r-adult']) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
});
afterAll(async () => {
  await db.$disconnect();
});

const rating = async (id: number) =>
  (await db.content.findUniqueOrThrow({ where: { id } })).maturityRatingId;

describe('applyContentUpdate: 視聴制限の子の記事への伝播', () => {
  it('本体の視聴制限が変わると子の記事へ届き、他の形式のバリアントへは届かない', async () => {
    const main = await db.content.create({
      data: { title: 'm', contentTypeId: 'manga', maturityRatingId: 'r-all' }
    });
    const article = await db.content.create({
      data: {
        title: 'a',
        contentTypeId: 'article',
        parentContentId: main.id,
        maturityRatingId: 'r-all'
      }
    });
    const variant = await db.content.create({
      data: {
        title: 'v',
        contentTypeId: 'manga',
        parentContentId: main.id,
        maturityRatingId: 'r-all'
      }
    });
    await applyContentUpdate(db, main.id, { maturityRatingId: 'r-adult' });
    expect(await rating(article.id)).toBe('r-adult');
    expect(await rating(variant.id)).toBe('r-all');
    await applyContentUpdate(db, main.id, { maturityRatingId: null });
    expect(await rating(article.id)).toBeNull();
  });

  it('視聴制限を送らない更新では子の記事は変わらない', async () => {
    const main = await db.content.create({
      data: { title: 'm', contentTypeId: 'manga', maturityRatingId: 'r-all' }
    });
    const article = await db.content.create({
      data: {
        title: 'a',
        contentTypeId: 'article',
        parentContentId: main.id,
        maturityRatingId: 'r-adult'
      }
    });
    await applyContentUpdate(db, main.id, { title: 'm2' });
    expect(await rating(article.id)).toBe('r-adult');
  });

  it('子自身の PUT は兄弟へ伝播しない', async () => {
    const main = await db.content.create({ data: { title: 'm', contentTypeId: 'manga' } });
    const a1 = await db.content.create({
      data: { title: 'a1', contentTypeId: 'article', parentContentId: main.id }
    });
    const a2 = await db.content.create({
      data: { title: 'a2', contentTypeId: 'article', parentContentId: main.id }
    });
    await applyContentUpdate(db, a1.id, { maturityRatingId: 'r-adult' });
    expect(await rating(a1.id)).toBe('r-adult');
    expect(await rating(a2.id)).toBeNull();
  });
});

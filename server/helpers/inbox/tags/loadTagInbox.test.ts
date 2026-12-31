// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../../prismaClient';
import { loadTagInbox, loadTagUsage } from './loadTagInbox';

// 採録・作品・タグを無条件 deleteMany するため専用 numbered DB（test294）
const db = createDb(`file:${path.resolve(__dirname, '../../../../prisma/test294.db')}`);
let siteA: number;
let siteB: number;

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.collectedHiddenTag.deleteMany();
  await db.content.deleteMany();
  await db.tag.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: '画像' },
    update: {}
  });
  siteA = (await db.platform.create({ data: { name: 'サイト A', type: 'purchase' } })).id;
  siteB = (await db.platform.create({ data: { name: 'サイト B', type: 'purchase' } })).id;
});
afterAll(async () => {
  await db.$disconnect();
});

const collect = (platformId: number, externalId: string, tagNames: string[], over: object = {}) =>
  db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      title: `作品 ${externalId}`,
      url: `https://example.com/${externalId}`,
      payload: JSON.stringify({ title: `作品 ${externalId}`, tagNames }),
      moduleVersion: 1,
      collectedAt: new Date(),
      ...over
    }
  });
const work = (platformId: number, externalId: string, deletedAt: Date | null = null) =>
  db.content.create({
    data: { title: 't', contentTypeId: 'image', platformId, externalId, deletedAt }
  });

describe('loadTagInbox', () => {
  it('マスタに無いタグだけを、採録の多い順に、登録済みの作品の数とサイトを添えて返す', async () => {
    await db.tag.create({ data: { title: '眼鏡', aliases: { create: { name: 'メガネ' } } } });
    await collect(siteA, '1', ['制服', '眼鏡', 'メガネ', '日常']);
    await collect(siteB, '1', ['制服']);
    await collect(siteB, '2', ['制服', '日常', '学園']);
    await work(siteB, '2');
    // 同じ ID でも、サイトが違えば別の作品
    await work(siteA, '2');
    expect(await loadTagInbox(db)).toEqual([
      { name: '制服', collectedCount: 3, workCount: 1, platformIds: [siteA, siteB], hidden: false },
      { name: '日常', collectedCount: 2, workCount: 1, platformIds: [siteA, siteB], hidden: false },
      { name: '学園', collectedCount: 1, workCount: 1, platformIds: [siteB], hidden: false }
    ]);
  });

  it('1 つの採録に同じタグが 2 回あっても 1 件と数え、ゴミ箱の作品は数えない', async () => {
    await collect(siteA, '1', ['制服', '制服']);
    await work(siteA, '1', new Date());
    expect(await loadTagInbox(db)).toMatchObject([
      { name: '制服', collectedCount: 1, workCount: 0 }
    ]);
  });

  it('登録済みのキャラと衣装に自動で分かれるものは出さず、片方でも未登録なら残す', async () => {
    await db.tagCategory.deleteMany();
    await db.tag.create({ data: { title: 'キャラA' } });
    await db.tag.create({
      data: { title: '制服', category: { create: { name: '衣装', autoSplit: true } } }
    });
    await collect(siteA, '1', ['キャラA(制服)', 'キャラA(水着)', 'キャラB(制服)']);
    expect((await loadTagInbox(db)).map((item) => item.name)).toEqual([
      'キャラA(水着)',
      'キャラB(制服)'
    ]);
  });

  it('「出さない」にしたタグには印を付ける', async () => {
    await collect(siteA, '1', ['新着']);
    await db.collectedHiddenTag.create({ data: { name: '新着' } });
    expect(await loadTagInbox(db)).toMatchObject([{ name: '新着', hidden: true }]);
  });

  it('中身が壊れた採録や、タグの無い採録があっても止まらない', async () => {
    await collect(siteA, '1', [], { payload: '{' });
    await collect(siteA, '2', [], { payload: '{"title":"t"}' });
    await collect(siteA, '3', ['制服']);
    expect(await loadTagInbox(db)).toHaveLength(1);
  });
});

describe('loadTagUsage', () => {
  it('選んだタグをどれか持つ登録済みの作品を、重なりは 1 回だけ数える', async () => {
    await collect(siteA, '1', ['ねこみみ', 'ネコミミ']);
    await collect(siteA, '2', ['ネコミミ']);
    await collect(siteA, '3', ['制服']);
    for (const id of ['1', '2', '3']) await work(siteA, id);
    expect((await loadTagUsage(db, ['ねこみみ', 'ネコミミ'])).workCount).toBe(2);
  });

  it('採録の例は、表紙のあるものを先に、新しい順で返す', async () => {
    const old = await collect(siteA, '1', ['制服'], { thumbnailPath: 'x/1.webp' });
    const plain = await collect(siteA, '2', ['制服']);
    const recent = await collect(siteA, '3', ['制服'], { thumbnailPath: 'x/3.webp' });
    expect((await loadTagUsage(db, ['制服'])).samples).toEqual([
      {
        collectedId: recent.id,
        title: '作品 3',
        thumbnailUrl: `/api/inbox/collected/${recent.id}/thumbnail`
      },
      {
        collectedId: old.id,
        title: '作品 1',
        thumbnailUrl: `/api/inbox/collected/${old.id}/thumbnail`
      },
      { collectedId: plain.id, title: '作品 2', thumbnailUrl: null }
    ]);
  });
});

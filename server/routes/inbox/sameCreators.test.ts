// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import type { SameCreatorsResponse } from '../../helpers/inbox/accounts/sameCreatorDtoTypes';
import { createEntityMergeRouter } from '../entityMerge';
import { createInboxRouter } from '.';

// platform / creator / 受け皿を無条件 deleteMany するため専用 numbered DB
const db = createTestDb('test297.db');

function buildApp(role = 'admin') {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role }));
  app.use('/api', createEntityMergeRouter(db, '/nonexistent'));
  app.use('/api', createInboxRouter(db, '/nonexistent'));
  app.use(errorHandler);
  return app;
}
const app = buildApp();

let fan = 0;
let pix = 0;
let nij = 0;

beforeEach(async () => {
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.content.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: '画像' },
    update: {}
  });
  const platform = async (name: string) =>
    (await db.platform.create({ data: { name, type: 'subscription' } })).id;
  fan = await platform('支援サイト');
  pix = await platform('投稿サイト');
  nij = await platform('つぶやきサイト');
});
afterAll(async () => {
  await db.$disconnect();
});

/** クリエイターを作り、サイトのアカウントを対応させる */
async function creator(name: string, ...accounts: [platformId: number, externalId: string][]) {
  const { id } = await db.creator.create({ data: { name } });
  for (const [platformId, payeeExternalId] of accounts) {
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId, creatorId: id }
    });
  }
  return id;
}
async function claim(
  [platformId, creatorExternalId]: [number, string],
  ...accounts: [platformName: string, externalId: string, basis: 'site' | 'link'][]
) {
  await db.collectedCreatorProfile.create({
    data: {
      platformId,
      creatorExternalId,
      name: creatorExternalId,
      lastSeenAt: new Date('2026-12-01T00:00:00Z'),
      accounts: {
        create: accounts.map(([platformName, externalId, basis]) => ({
          platformName,
          externalId,
          basis
        }))
      }
    }
  });
}
/** 購入作品を持たせる（使用件数を増やす） */
async function works(authorId: number, count: number) {
  for (let i = 0; i < count; i++) {
    const content = await db.content.create({
      data: { title: `作品${authorId}-${i}`, contentTypeId: 'image' }
    });
    await db.contentPurchase.create({ data: { contentId: content.id, authorId } });
  }
}
const load = async (): Promise<SameCreatorsResponse> => {
  const res = await request(app).get('/api/inbox/creators/same');
  expect(res.status).toBe(200);
  return res.body;
};
const separate = (creatorIds: number[], value = true) =>
  request(app).post('/api/inbox/creators/separate').send({ creatorIds, separate: value });
const idsOf = ({ groups }: SameCreatorsResponse) =>
  groups.map((group) => group.creators.map(({ id }) => id));

describe('GET /inbox/creators/same', () => {
  it('サイトが同じ人と示す 2 人が別々のクリエイターなら、理由と手がかりのアカウントを付けて出す', async () => {
    const few = await creator('水玉ぱれっと', [fan, 'mizu']);
    const many = await creator('みずたま', [pix, '100'], [nij, 'mizutama']);
    await works(many, 2);
    await claim([fan, 'mizu'], ['投稿サイト', '100', 'site']);

    expect((await load()).groups).toEqual([
      {
        reasons: [{ basis: 'site', fromPlatform: '支援サイト', toPlatform: '投稿サイト' }],
        creators: [
          {
            id: many,
            name: 'みずたま',
            distinguishingText: null,
            iconPath: null,
            usageCount: 2,
            accounts: [
              { platformName: '投稿サイト', externalId: '100', evidence: true },
              { platformName: 'つぶやきサイト', externalId: 'mizutama', evidence: false }
            ]
          },
          {
            id: few,
            name: '水玉ぱれっと',
            distinguishingText: null,
            iconPath: null,
            usageCount: 0,
            accounts: [{ platformName: '支援サイト', externalId: 'mizu', evidence: true }]
          }
        ]
      }
    ]);
  });

  it('互いのリンクなら出し、片方だけのリンクは出さない', async () => {
    const a = await creator('A', [fan, 'a']);
    const b = await creator('B', [pix, 'b']);
    await creator('C', [nij, 'c']);
    await claim([fan, 'a'], ['投稿サイト', 'b', 'link'], ['つぶやきサイト', 'c', 'link']);
    await claim([pix, 'b'], ['支援サイト', 'a', 'link']);

    const body = await load();
    expect(idsOf(body)).toEqual([[a, b]]);
    expect(body.groups[0]?.reasons).toEqual([{ basis: 'link' }]);
  });

  it('組が多くても、DB の変数の上限に当たらない', async () => {
    const COUNT = 1_200;
    const { id: firstId } = await db.creator.create({ data: { name: '先頭' } });
    const ids = Array.from({ length: COUNT * 2 }, (_, i) => firstId + 1 + i);
    await db.creator.createMany({ data: ids.map((id) => ({ id, name: `作者${id}` })) });
    await db.collectedPayeeCreator.createMany({
      data: ids.map((creatorId, i) => ({
        platformId: i % 2 === 0 ? fan : pix,
        payeeExternalId: `a${Math.floor(i / 2)}`,
        creatorId
      }))
    });
    await db.collectedCreatorProfile.createMany({
      data: Array.from({ length: COUNT }, (_, i) => ({
        id: i + 1,
        platformId: fan,
        creatorExternalId: `a${i}`,
        name: '作者',
        lastSeenAt: new Date('2026-12-01T00:00:00Z')
      }))
    });
    await db.collectedCreatorAccount.createMany({
      data: Array.from({ length: COUNT }, (_, i) => ({
        profileId: i + 1,
        platformName: '投稿サイト',
        externalId: `a${i}`,
        basis: 'site'
      }))
    });
    expect((await load()).groups).toHaveLength(COUNT);
  });

  it('同じクリエイターの中のつながりは、理由に出さない', async () => {
    await creator('A', [fan, 'a'], [pix, 'a']);
    await creator('B', [nij, 'b']);
    await claim([fan, 'a'], ['投稿サイト', 'a', 'site'], ['つぶやきサイト', 'b', 'link']);
    await claim([nij, 'b'], ['支援サイト', 'a', 'link']);

    expect((await load()).groups[0]?.reasons).toEqual([{ basis: 'link' }]);
  });
});

describe('POST /inbox/creators/separate', () => {
  it('「別の人」にした組は出なくなり、取り消すとまた出る', async () => {
    const a = await creator('A', [fan, 'a']);
    const b = await creator('B', [pix, 'b']);
    await claim([fan, 'a'], ['投稿サイト', 'b', 'site']);

    expect((await separate([b, a])).status).toBe(200);
    const hidden = await load();
    expect(hidden.groups).toEqual([]);
    expect(hidden.separated.map((pair) => pair.map(({ name }) => name))).toEqual([['A', 'B']]);

    expect((await separate([a, b], false)).status).toBe(200);
    const shown = await load();
    expect(idsOf(shown)).toEqual([[a, b]]);
    expect(shown.separated).toEqual([]);
  });

  it('全員を別の人にした後に新しい人が加わったら、もう一度出す', async () => {
    const a = await creator('A', [fan, 'a']);
    const b = await creator('B', [pix, 'b']);
    await claim([fan, 'a'], ['投稿サイト', 'b', 'site'], ['つぶやきサイト', 'c', 'site']);
    await separate([a, b]);
    expect((await load()).groups).toEqual([]);

    const c = await creator('C', [nij, 'c']);
    expect(idsOf(await load())).toEqual([[a, b, c]]);
    await separate([a, b, c]);
    expect((await load()).groups).toEqual([]);
  });

  it('1 人だけ・上限を超える・知らない項目は 400、いないクリエイターは 404 で何も書かない', async () => {
    const a = await creator('A');
    expect((await separate([a, a])).status).toBe(400);
    expect((await separate(Array.from({ length: 51 }, (_, i) => i + 1))).status).toBe(400);
    const res = await request(app)
      .post('/api/inbox/creators/separate')
      .send({ creatorIds: [a, a + 1], separate: true, extra: 1 });
    expect(res.status).toBe(400);
    expect((await separate([a, a + 9999])).status).toBe(404);
    expect((await load()).separated).toEqual([]);
  });

  it('管理者以外は使えない', async () => {
    const res = await request(buildApp('user')).get('/api/inbox/creators/same');
    expect(res.status).toBe(403);
  });
});

describe('POST /creators/merge', () => {
  it('統合して 1 人になったら、待っていた別のサイトのアカウントにも対応を広げる', async () => {
    const a = await creator('A', [fan, 'a']);
    const b = await creator('B', [pix, 'b']);
    await claim([fan, 'a'], ['投稿サイト', 'b', 'site'], ['つぶやきサイト', 'c', 'site']);

    const res = await request(app)
      .post('/api/creators/merge')
      .send({ fromId: b, toId: a, keepName: 'to' });
    expect(res.status).toBe(200);
    const mapped = await db.collectedPayeeCreator.findMany({ orderBy: { id: 'asc' } });
    expect(mapped.map((m) => [m.payeeExternalId, m.creatorId])).toEqual([
      ['a', a],
      ['b', a],
      ['c', a]
    ]);
    expect((await load()).groups).toEqual([]);
  });
});

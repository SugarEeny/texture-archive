// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../test/createTestApp';
import { createPeopleSuggestionsRouter } from './peopleSuggestions';
import { stubAuth } from '../test/stubAuth';

// content を作成・削除するため専用 numbered DB を使う（.claude/rules/testing.md）
const db = createTestDb('test88.db');

interface SuggestionItem {
  id: number;
  name: string;
  distinguishingText: string | null;
  iconPath: string | null;
  totalCount: number;
  countsByContentType: Record<string, number>;
  aliases: string[];
  nameReading?: string | null;
}

function buildApp(auth: express.RequestHandler): express.Express {
  const app = express();
  app.use(express.json());
  app.use(auth);
  app.use('/api', createPeopleSuggestionsRouter(db));
  return app;
}

let app!: express.Express;

beforeAll(async () => {
  app = buildApp(stubAuth());

  // db push 直後の DB はマスタが空なので FK が要るものは upsert で用意する
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '作者' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    create: { id: 'r18', name: 'R18' },
    update: {}
  });
});

const TEST_PREFIX = '__people_suggestions_test__';

async function cleanup() {
  await db.contentCreatorAssignment.deleteMany({});
  await db.contentSubscription.deleteMany({});
  await db.contentSocialMedia.deleteMany({});
  await db.contentPurchase.deleteMany({});
  await db.content.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
  // 別名テストが作る行。子（別名表）を先に消す（親の cascade 任せにしない。tags.test.ts と同じ流儀）
  await db.creatorAlias.deleteMany({ where: { creator: { name: { startsWith: TEST_PREFIX } } } });
  await db.publisherAlias.deleteMany({
    where: { publisher: { name: { startsWith: TEST_PREFIX } } }
  });
  await db.creator.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
  await db.publisher.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

describe('GET /api/people-suggestions', () => {
  it('creators と publishers の両方を返す', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}c` } });
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}p` } });

    const res = await request(app).get('/api/people-suggestions');

    expect(res.status).toBe(200);
    const found = (list: SuggestionItem[], id: number) => list.find((x) => x.id === id);
    expect(found(res.body.creators, creator.id)?.name).toBe(`${TEST_PREFIX}c`);
    expect(found(res.body.publishers, publisher.id)?.name).toBe(`${TEST_PREFIX}p`);
  });
});

describe('GET /api/people-suggestions — 読み', () => {
  it('publishers の行に nameReading を載せる（無ければ null）。creators には載せない', async () => {
    const withReading = await db.publisher.create({
      data: { name: `${TEST_PREFIX}r1`, nameReading: 'ヨミ' }
    });
    const bare = await db.publisher.create({ data: { name: `${TEST_PREFIX}r2` } });
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}rc` } });

    const res = await request(app).get('/api/people-suggestions');

    const find = (list: SuggestionItem[], id: number) => list.find((x) => x.id === id);
    expect(find(res.body.publishers, withReading.id)?.nameReading).toBe('ヨミ');
    expect(find(res.body.publishers, bare.id)?.nameReading).toBeNull();
    expect(find(res.body.creators, creator.id)).not.toHaveProperty('nameReading');
  });
});

describe('GET /api/people-suggestions — 使用件数', () => {
  it('countsByContentType を作品形式別に返し、totalCount は形式を問わない合計になる', async () => {
    await db.contentType.upsert({
      where: { id: 'novel' },
      create: { id: 'novel', name: '小説' },
      update: {}
    });
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}counts` } });
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}counts` } });

    for (const [i, typeId] of ['manga', 'manga', 'novel'].entries()) {
      const content = await db.content.create({
        data: { title: `${TEST_PREFIX}counts${i}`, contentTypeId: typeId }
      });
      await db.contentCreatorAssignment.create({
        data: { contentId: content.id, creatorId: creator.id, creatorTypeId: 'author' }
      });
      await db.contentPurchase.create({
        data: { contentId: content.id, publisherId: publisher.id }
      });
    }

    const res = await request(app).get('/api/people-suggestions');

    const c = (res.body.creators as SuggestionItem[]).find((x) => x.id === creator.id);
    expect(c?.totalCount).toBe(3);
    expect(c?.countsByContentType).toEqual({ manga: 2, novel: 1 });
    const p = (res.body.publishers as SuggestionItem[]).find((x) => x.id === publisher.id);
    expect(p?.totalCount).toBe(3);
    expect(p?.countsByContentType).toEqual({ manga: 2, novel: 1 });
  });
});

describe('GET /api/people-suggestions — overview との契約差', () => {
  it('作品0件の人も返す（overview は落とすが候補では落とさない）', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}zero` } });
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}zero` } });

    const res = await request(app).get('/api/people-suggestions');

    const c = (res.body.creators as SuggestionItem[]).find((x) => x.id === creator.id);
    expect(c).toBeDefined();
    expect(c?.totalCount).toBe(0);
    expect(c?.countsByContentType).toEqual({});
    const p = (res.body.publishers as SuggestionItem[]).find((x) => x.id === publisher.id);
    expect(p).toBeDefined();
    expect(p?.totalCount).toBe(0);
    expect(p?.countsByContentType).toEqual({});
  });

  it('同名2件を別 id でそれぞれ返す（master-data の distinct とは別契約）', async () => {
    const a = await db.creator.create({
      data: { name: `${TEST_PREFIX}同名`, distinguishingText: '漫画家' }
    });
    const b = await db.creator.create({
      data: { name: `${TEST_PREFIX}同名`, distinguishingText: '声優' }
    });

    const res = await request(app).get('/api/people-suggestions');

    const sameName = (res.body.creators as SuggestionItem[]).filter(
      (x) => x.name === `${TEST_PREFIX}同名`
    );
    expect(sameName.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
    // distinguishingText は creator のみ返す（同名を見分ける唯一の手掛かり）
    expect(sameName.map((x) => x.distinguishingText).sort()).toEqual(['声優', '漫画家']);
  });

  it('publisher の distinguishingText は常に null', async () => {
    // Publisher.name は @unique なので同名は作れない。creator と行の形を揃えるための null 固定
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}pub` } });

    const res = await request(app).get('/api/people-suggestions');

    const p = (res.body.publishers as SuggestionItem[]).find((x) => x.id === publisher.id);
    expect(p).toBeDefined();
    expect(p?.distinguishingText).toBeNull();
  });
});

describe('GET /api/people-suggestions — 別名', () => {
  it('creators / publishers の行に aliases を含む（無ければ空配列）', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}alias-c` } });
    await db.creatorAlias.create({
      data: { name: `${TEST_PREFIX}alias-c旧名`, creatorId: creator.id }
    });
    const bareCreator = await db.creator.create({ data: { name: `${TEST_PREFIX}no-alias-c` } });
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}alias-p` } });
    await db.publisherAlias.create({
      data: { name: `${TEST_PREFIX}alias-p旧名`, publisherId: publisher.id }
    });

    const res = await request(app).get('/api/people-suggestions');

    const c = (res.body.creators as SuggestionItem[]).find((x) => x.id === creator.id);
    expect(c?.aliases).toEqual([`${TEST_PREFIX}alias-c旧名`]);
    const bare = (res.body.creators as SuggestionItem[]).find((x) => x.id === bareCreator.id);
    expect(bare?.aliases).toEqual([]);
    const p = (res.body.publishers as SuggestionItem[]).find((x) => x.id === publisher.id);
    expect(p?.aliases).toEqual([`${TEST_PREFIX}alias-p旧名`]);
  });
});

describe('GET /api/people-suggestions — 母集合', () => {
  it('バリアント子と削除済みの作品は数えない', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}excluded` } });
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}excluded` } });
    const parent = await db.content.create({
      data: { title: `${TEST_PREFIX}parent`, contentTypeId: 'manga' }
    });
    const child = await db.content.create({
      data: { title: `${TEST_PREFIX}child`, contentTypeId: 'manga', parentContentId: parent.id }
    });
    const deleted = await db.content.create({
      data: { title: `${TEST_PREFIX}deleted`, contentTypeId: 'manga', deletedAt: new Date() }
    });
    for (const c of [child, deleted]) {
      await db.contentCreatorAssignment.create({
        data: { contentId: c.id, creatorId: creator.id, creatorTypeId: 'author' }
      });
      await db.contentPurchase.create({ data: { contentId: c.id, publisherId: publisher.id } });
    }

    const res = await request(app).get('/api/people-suggestions');

    const c = (res.body.creators as SuggestionItem[]).find((x) => x.id === creator.id);
    expect(c?.totalCount).toBe(0);
    const p = (res.body.publishers as SuggestionItem[]).find((x) => x.id === publisher.id);
    expect(p?.totalCount).toBe(0);
  });

  it('視聴制限で見えない作品は数えない', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}maturity` } });
    for (const [i, maturityRatingId] of [null, 'r18'].entries()) {
      const content = await db.content.create({
        data: { title: `${TEST_PREFIX}m${i}`, contentTypeId: 'manga', maturityRatingId }
      });
      await db.contentCreatorAssignment.create({
        data: { contentId: content.id, creatorId: creator.id, creatorTypeId: 'author' }
      });
    }

    const unrestricted = await request(app).get('/api/people-suggestions');
    expect(
      (unrestricted.body.creators as SuggestionItem[]).find((x) => x.id === creator.id)?.totalCount
    ).toBe(2);

    // r18 を許可しない制限ユーザー。未設定作品のみ見える
    const restrictedApp = buildApp(
      stubAuth({ role: 'user', allowedMaturityIds: [], allowUnrated: true })
    );
    const restricted = await request(restrictedApp).get('/api/people-suggestions');
    expect(
      (restricted.body.creators as SuggestionItem[]).find((x) => x.id === creator.id)?.totalCount
    ).toBe(1);
  });
});

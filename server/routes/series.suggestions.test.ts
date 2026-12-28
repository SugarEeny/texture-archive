// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../test/createTestApp';
import { createSeriesRouter } from './series';
import { stubAuth } from '../test/stubAuth';

// content / series を作成・削除するため専用 numbered DB を使う（.claude/rules/testing.md）
const db = createTestDb('test94.db');

interface SeriesSuggestion {
  id: number;
  name: string;
  distinguishingText: string | null;
  iconPath: string | null;
  imageUrl: string | null;
  totalCount: number;
  countsByContentType: Record<string, number>;
  aliases: string[];
}

function buildApp(auth: express.RequestHandler): express.Express {
  const app = express();
  app.use(express.json());
  app.use(auth);
  app.use('/api', createSeriesRouter(db));
  return app;
}

let app!: express.Express;

beforeAll(async () => {
  app = buildApp(stubAuth());

  // db push 直後の DB はマスタが空なので FK が要るものは upsert で用意する
  for (const [id, name] of [
    ['manga', '漫画'],
    ['novel', '小説']
  ]) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    create: { id: 'r18', name: 'R18' },
    update: {}
  });
});

const TEST_PREFIX = '__series_suggestions_test__';

async function cleanup() {
  await db.content.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
  // 別名テストが作る行。子（別名表）を先に消す（親の cascade 任せにしない。tags.test.ts と同じ流儀）
  await db.seriesAlias.deleteMany({ where: { series: { title: { startsWith: TEST_PREFIX } } } });
  await db.series.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

/** 作品を1件作る。既定は漫画・サムネ無し・巻数無し */
async function makeContent(
  seriesId: number | null,
  overrides: {
    suffix?: string;
    contentTypeId?: string;
    volNumber?: number | null;
    thumbnailPath?: string | null;
    maturityRatingId?: string | null;
    parentContentId?: number | null;
    deletedAt?: Date | null;
  } = {}
) {
  return db.content.create({
    data: {
      title: `${TEST_PREFIX}${overrides.suffix ?? Math.random()}`,
      contentTypeId: overrides.contentTypeId ?? 'manga',
      seriesId,
      volNumber: overrides.volNumber ?? null,
      thumbnailPath: overrides.thumbnailPath ?? null,
      maturityRatingId: overrides.maturityRatingId ?? null,
      parentContentId: overrides.parentContentId ?? null,
      deletedAt: overrides.deletedAt ?? null
    }
  });
}

async function fetchSuggestions(target: express.Express = app): Promise<SeriesSuggestion[]> {
  const res = await request(target).get('/api/series-suggestions');
  expect(res.status).toBe(200);
  return res.body as SeriesSuggestion[];
}

describe('GET /api/series-suggestions', () => {
  it('title を name として返し、シリーズが持たない項目は null で埋める', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}名前` } });

    const found = (await fetchSuggestions()).find((s) => s.id === series.id);

    expect(found?.name).toBe(`${TEST_PREFIX}名前`);
    expect(found?.distinguishingText).toBeNull();
    expect(found?.iconPath).toBeNull();
  });

  it('作品0件のシリーズも返す（overview は落とすが候補では落とさない）', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}空` } });

    const found = (await fetchSuggestions()).find((s) => s.id === series.id);

    expect(found).toBeDefined();
    expect(found?.totalCount).toBe(0);
    expect(found?.countsByContentType).toEqual({});
    expect(found?.imageUrl).toBeNull();
  });

  it('countsByContentType を作品形式別に返し、totalCount は形式を問わない合計になる', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}件数` } });
    await makeContent(series.id, { suffix: 'a', contentTypeId: 'manga' });
    await makeContent(series.id, { suffix: 'b', contentTypeId: 'manga' });
    await makeContent(series.id, { suffix: 'c', contentTypeId: 'novel' });

    const found = (await fetchSuggestions()).find((s) => s.id === series.id);

    expect(found?.totalCount).toBe(3);
    expect(found?.countsByContentType).toEqual({ manga: 2, novel: 1 });
  });

  it('imageUrl は巻数が最小のサムネ持ち作品を指す', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}代表` } });
    const vol1 = await makeContent(series.id, { suffix: 'v1', volNumber: 1, thumbnailPath: 't1' });
    await makeContent(series.id, { suffix: 'v2', volNumber: 2, thumbnailPath: 't2' });

    const found = (await fetchSuggestions()).find((s) => s.id === series.id);

    expect(found?.imageUrl).toBe(`/api/media/${vol1.id}/thumbnail`);
  });

  it('サムネを持つ作品が1件も無ければ imageUrl は null', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}サムネ無` } });
    await makeContent(series.id, { suffix: 'n1', volNumber: 1, thumbnailPath: null });

    const found = (await fetchSuggestions()).find((s) => s.id === series.id);

    expect(found?.imageUrl).toBeNull();
  });
});

describe('GET /api/series-suggestions — 別名', () => {
  it('別名を含む（無ければ空配列）', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}別名本題` } });
    await db.seriesAlias.create({ data: { name: `${TEST_PREFIX}別名旧題`, seriesId: series.id } });
    const bare = await db.series.create({ data: { title: `${TEST_PREFIX}別名無` } });

    const suggestions = await fetchSuggestions();

    const found = suggestions.find((s) => s.id === series.id);
    expect(found?.aliases).toEqual([`${TEST_PREFIX}別名旧題`]);
    const foundBare = suggestions.find((s) => s.id === bare.id);
    expect(foundBare?.aliases).toEqual([]);
  });
});

describe('GET /api/series-suggestions — 母集合は /series/overview と同一', () => {
  it('バリアント子と削除済みは数えず、代表サムネにも使わない', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}母集合` } });
    const parent = await makeContent(series.id, {
      suffix: 'parent',
      volNumber: 5,
      thumbnailPath: 'parent'
    });
    await makeContent(series.id, {
      suffix: 'child',
      volNumber: 1,
      thumbnailPath: 'child',
      parentContentId: parent.id
    });
    await makeContent(series.id, {
      suffix: 'deleted',
      volNumber: 2,
      thumbnailPath: 'deleted',
      deletedAt: new Date()
    });

    const found = (await fetchSuggestions()).find((s) => s.id === series.id);

    expect(found?.totalCount).toBe(1);
    expect(found?.imageUrl).toBe(`/api/media/${parent.id}/thumbnail`);
  });

  it('視聴制限で見えない作品は数えない（シリーズ自体は候補に残る）', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}制限` } });
    await makeContent(series.id, {
      suffix: 'r18',
      volNumber: 1,
      thumbnailPath: 'r18',
      maturityRatingId: 'r18'
    });

    // stubAuth の既定は admin で、admin は視聴制限を素通しする（isUnrestricted）
    const restricted = buildApp(
      stubAuth({ role: 'user', allowedMaturityIds: [], allowUnrated: false })
    );
    const found = (await fetchSuggestions(restricted)).find((s) => s.id === series.id);

    expect(found).toBeDefined();
    expect(found?.totalCount).toBe(0);
    expect(found?.imageUrl).toBeNull();
  });
});

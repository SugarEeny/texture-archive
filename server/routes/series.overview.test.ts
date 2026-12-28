// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import { createSeriesRouter } from './series';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';

// content を作成・削除するため専用 numbered DB を使う（.claude/rules/testing.md）
const testDbPath = path.resolve(__dirname, '../../prisma/test47.db');
const db = createDb(`file:${testDbPath}`);

let app!: express.Express;

beforeAll(async () => {
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createSeriesRouter(db));

  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    create: { id: 'r18', name: 'R18' },
    update: {}
  });
});

const TEST_PREFIX = '__series_overview_test__';

async function cleanup() {
  await db.content.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
  await db.series.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
  await db.creator.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
  await db.publisher.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

describe('GET /api/series/overview', () => {
  it('作品が0件のシリーズは一覧に含めない', async () => {
    await db.series.create({ data: { title: `${TEST_PREFIX}zero` } });
    const res = await request(app).get('/api/series/overview');
    expect(res.status).toBe(200);
    const item = res.body.find((s: { name: string }) => s.name === `${TEST_PREFIX}zero`);
    expect(item).toBeUndefined();
  });

  it('title を name として返し、所属作品数を contentCount として返す', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}s1` } });
    await db.content.create({
      data: { title: `${TEST_PREFIX}c1`, contentTypeId: 'manga', seriesId: series.id }
    });
    await db.content.create({
      data: { title: `${TEST_PREFIX}c2`, contentTypeId: 'manga', seriesId: series.id }
    });

    const res = await request(app).get('/api/series/overview');
    const item = res.body.find((s: { id: number }) => s.id === series.id);
    expect(item).toBeDefined();
    expect(item.name).toBe(`${TEST_PREFIX}s1`);
    expect(item.contentCount).toBe(2);
  });

  it('thumbnails に maturityRatingId を含める', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}maturity` } });
    await db.content.create({
      data: {
        title: `${TEST_PREFIX}c3`,
        contentTypeId: 'manga',
        maturityRatingId: 'r18',
        seriesId: series.id
      }
    });

    const res = await request(app).get('/api/series/overview');
    const item = res.body.find((s: { id: number }) => s.id === series.id);
    expect(item.thumbnails[0].maturityRatingId).toBe('r18');
  });

  it('削除済みの作品は数えない', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}deleted` } });
    await db.content.create({
      data: {
        title: `${TEST_PREFIX}c4`,
        contentTypeId: 'manga',
        seriesId: series.id,
        deletedAt: new Date()
      }
    });

    const res = await request(app).get('/api/series/overview');
    const item = res.body.find((s: { id: number }) => s.id === series.id);
    expect(item).toBeUndefined();
  });

  it('別名があれば名前の配列で返し、無ければ空配列', async () => {
    const withAlias = await db.series.create({
      data: { title: `${TEST_PREFIX}al1`, aliases: { create: [{ name: `${TEST_PREFIX}旧名` }] } }
    });
    const without = await db.series.create({ data: { title: `${TEST_PREFIX}al2` } });
    for (const s of [withAlias, without]) {
      await db.content.create({
        data: { title: `${TEST_PREFIX}ca${s.id}`, contentTypeId: 'manga', seriesId: s.id }
      });
    }

    const res = await request(app).get('/api/series/overview');
    const a = res.body.find((s: { id: number }) => s.id === withAlias.id);
    const b = res.body.find((s: { id: number }) => s.id === without.id);
    expect(a.aliases).toEqual([`${TEST_PREFIX}旧名`]);
    expect(b.aliases).toEqual([]);
  });

  describe('imageUrl（1 巻のサムネ）', () => {
    const mk = (seriesId: number, name: string, volNumber: number | null, thumb: boolean) =>
      db.content.create({
        data: {
          title: `${TEST_PREFIX}${name}`,
          contentTypeId: 'manga',
          seriesId,
          volNumber,
          thumbnailPath: thumb ? 'x.webp' : null
        }
      });
    const fetchItem = async (id: number) => {
      const res = await request(app).get('/api/series/overview');
      return res.body.find((s: { id: number }) => s.id === id);
    };

    it('巻数が最小の作品のサムネを返す（新しい作品が後から増えても変わらない）', async () => {
      const series = await db.series.create({ data: { title: `${TEST_PREFIX}img1` } });
      await mk(series.id, 'v3', 3, true);
      const v1 = await mk(series.id, 'v1', 1, true);
      await mk(series.id, 'v2', 2, true);
      expect((await fetchItem(series.id)).imageUrl).toBe(`/api/media/${v1.id}/thumbnail`);
    });

    it('同じ巻数なら id が最小の作品を選び、巻数なしは後ろへ回す', async () => {
      const series = await db.series.create({ data: { title: `${TEST_PREFIX}img2` } });
      await mk(series.id, 'novol', null, true);
      const first = await mk(series.id, 'a', 2, true);
      await mk(series.id, 'b', 2, true);
      expect((await fetchItem(series.id)).imageUrl).toBe(`/api/media/${first.id}/thumbnail`);
    });

    it('サムネを持つ作品が無ければ null', async () => {
      const series = await db.series.create({ data: { title: `${TEST_PREFIX}img3` } });
      await mk(series.id, 'nothumb', 1, false);
      expect((await fetchItem(series.id)).imageUrl).toBeNull();
    });
  });
});

describe('GET /api/series/:id/profile', () => {
  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).get('/api/series/999999/profile');
    expect(res.status).toBe(404);
  });

  it('title を name として返し totalCount を返す', async () => {
    const series = await db.series.create({ data: { title: `${TEST_PREFIX}profile` } });
    await db.content.create({
      data: { title: `${TEST_PREFIX}c5`, contentTypeId: 'manga', seriesId: series.id }
    });

    const res = await request(app).get(`/api/series/${series.id}/profile`);
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(`${TEST_PREFIX}profile`);
    expect(res.body.totalCount).toBe(1);
  });

  describe('見出し用の imageUrl / finishedCount / credits', () => {
    const fetchProfile = async (id: number) =>
      (await request(app).get(`/api/series/${id}/profile`)).body;

    it('imageUrl は 1 巻のサムネ、サムネが無ければ null', async () => {
      const series = await db.series.create({ data: { title: `${TEST_PREFIX}pimg` } });
      expect((await fetchProfile(series.id)).imageUrl).toBeNull();
      await db.content.create({
        data: {
          title: `${TEST_PREFIX}p2`,
          contentTypeId: 'manga',
          seriesId: series.id,
          volNumber: 2,
          thumbnailPath: 'x.webp'
        }
      });
      const v1 = await db.content.create({
        data: {
          title: `${TEST_PREFIX}p1`,
          contentTypeId: 'manga',
          seriesId: series.id,
          volNumber: 1,
          thumbnailPath: 'x.webp'
        }
      });
      expect((await fetchProfile(series.id)).imageUrl).toBe(`/api/media/${v1.id}/thumbnail`);
    });

    it('finishedCount は閲覧ユーザーが読了した作品だけ数える', async () => {
      await ensureTestUser(db);
      const series = await db.series.create({ data: { title: `${TEST_PREFIX}pfin` } });
      const mkc = (name: string) =>
        db.content.create({
          data: { title: `${TEST_PREFIX}${name}`, contentTypeId: 'manga', seriesId: series.id }
        });
      const done = await mkc('done');
      const partial = await mkc('partial');
      await mkc('none');
      await db.contentProgress.create({
        data: { contentId: done.id, userId: TEST_USER_ID, isFinished: true }
      });
      await db.contentProgress.create({
        data: { contentId: partial.id, userId: TEST_USER_ID, isFinished: false }
      });
      const body = await fetchProfile(series.id);
      expect(body.totalCount).toBe(3);
      expect(body.finishedCount).toBe(1);
    });

    it('credits はクリエイター（役割付き）→ 出版社の順で返す', async () => {
      const series = await db.series.create({ data: { title: `${TEST_PREFIX}pcred` } });
      const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}creator` } });
      const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}pub` } });
      await db.creatorType.upsert({
        where: { id: 'author' },
        create: { id: 'author', name: '作者' },
        update: {}
      });
      await db.content.create({
        data: {
          title: `${TEST_PREFIX}cred1`,
          contentTypeId: 'manga',
          seriesId: series.id,
          contentCreatorAssignments: { create: { creatorId: creator.id, creatorTypeId: 'author' } },
          contentPurchase: { create: { publisherId: publisher.id } }
        }
      });
      const body = await fetchProfile(series.id);
      expect(body.credits).toEqual([
        { kind: 'creator', id: creator.id, name: creator.name, role: expect.any(String), count: 1 },
        { kind: 'publisher', id: publisher.id, name: publisher.name, count: 1 }
      ]);
    });
  });
});

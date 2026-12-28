// @vitest-environment node
/**
 * 採録 1 件向けの候補口（`GET /inbox/collected/:id/candidates`）。突き合わせの規則そのものは
 * `helpers/inbox/matchCandidates.test.ts` が見るので、ここは HTTP の見え方だけを固定する。
 *
 * `createTestApp` を使わず express を手組みするのは、あちらが errorHandler を
 * ルータより先に登録しており HttpError の status を検証できないため（inboxMatch.test.ts と同じ）。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { registerCandidatesRoute } from './inbox/candidates';
import { resetTitleIndexCacheForTest } from '../helpers/titleCarryover/titleIndexCache';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';

// content / platform を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test149.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
const router = express.Router();
registerCandidatesRoute(router, db);
app.use('/api', router);
app.use(errorHandler);

let platformId: number;

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  platformId = (await db.platform.create({ data: { name: 'サイトA', type: 'purchase' } })).id;
  resetTitleIndexCacheForTest();
});

afterAll(async () => {
  await db.$disconnect();
});

async function seed(externalId: string, title: string) {
  return db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ title, creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-09-01T00:00:00.000Z')
    }
  });
}

describe('GET /api/inbox/collected/:id/candidates', () => {
  it('200 で候補を返す', async () => {
    const collected = await seed('RJ01', '魔女の旅立ち 第1巻');
    const content = await db.content.create({
      data: { title: '魔女の旅立ち', contentTypeId: 'manga' }
    });

    const res = await request(app).get(`/api/inbox/collected/${collected.id}/candidates`);

    expect(res.status).toBe(200);
    expect(res.body.candidates.length).toBeGreaterThanOrEqual(1);
    expect(res.body.candidates[0].contentId).toBe(content.id);
  });

  it('存在しない id は 404', async () => {
    const res = await request(app).get('/api/inbox/collected/999999/candidates');
    expect(res.status).toBe(404);
  });

  it('数値でない id も 404', async () => {
    const res = await request(app).get('/api/inbox/collected/abc/candidates');
    expect(res.status).toBe(404);
  });

  it('紐付け済みの採録は candidates: []', async () => {
    const collected = await seed('RJ01', '魔女の旅立ち');
    await db.content.create({
      data: { title: '魔女の旅立ち', contentTypeId: 'manga', platformId, externalId: 'RJ01' }
    });

    const res = await request(app).get(`/api/inbox/collected/${collected.id}/candidates`);

    expect(res.status).toBe(200);
    expect(res.body.candidates).toEqual([]);
  });
});

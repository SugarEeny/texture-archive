// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createTestDb } from '../test/createTestApp';
import { stubAuth, ensureTestUser } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { createCarryoverCandidatesRouter } from './carryoverCandidates';
import { resetTitleIndexCacheForTest } from '../helpers/titleCarryover/titleIndexCache';

const db = createTestDb('test95.db');
// プレフィックスは意図的に短くする。長い共通接頭辞は bigram Dice を押し上げてしまい、
// 「無関係なタイトルは返らない」の検証が通らなくなる（実際に踏んだ）。
// この DB はこのファイル専用なので、短くても他ファイルと衝突しない
const PREFIX = '__cc__';

function buildApp(auth = stubAuth()): express.Express {
  const app = express();
  app.use(express.json());
  app.use(auth);
  app.use('/api', createCarryoverCandidatesRouter(db));
  app.use(errorHandler);
  return app;
}

async function seedContent(title: string, extra: Record<string, unknown> = {}): Promise<number> {
  const content = await db.content.create({
    data: { title, contentTypeId: 'manga', ...extra }
  });
  return content.id;
}

beforeAll(async () => {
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
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    create: { id: 'r18', name: 'R18' },
    update: {}
  });
  await ensureTestUser(db);
});

beforeEach(async () => {
  await db.content.deleteMany({ where: { title: { startsWith: PREFIX } } });
  await db.publisher.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await db.platform.deleteMany({ where: { name: { startsWith: PREFIX } } });
  resetTitleIndexCacheForTest();
});

afterAll(async () => {
  await db.content.deleteMany({ where: { title: { startsWith: PREFIX } } });
  await db.publisher.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await db.platform.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await db.$disconnect();
});

describe('GET /api/carryover-candidates', () => {
  it('1文字のタイトルでは候補を返さない', async () => {
    await seedContent(`${PREFIX}あ`);

    const res = await request(buildApp()).get('/api/carryover-candidates?title=あ').expect(200);

    expect(res.body.candidates).toEqual([]);
  });

  it('巻数だけが違う作品を類似度1.0で返す', async () => {
    const id = await seedContent(`${PREFIX}ダンジョン飯 1巻`);

    const res = await request(buildApp())
      .get(`/api/carryover-candidates?title=${encodeURIComponent(`${PREFIX}ダンジョン飯 2巻`)}`)
      .expect(200);

    expect(res.body.candidates).toHaveLength(1);
    expect(res.body.candidates[0].contentId).toBe(id);
    expect(res.body.candidates[0].score).toBe(1);
    expect(res.body.candidates[0].title).toBe(`${PREFIX}ダンジョン飯 1巻`);
  });

  it('無関係なタイトルは閾値未満なので返さない', async () => {
    await seedContent(`${PREFIX}進撃の巨人 1巻`);

    const res = await request(buildApp())
      .get(`/api/carryover-candidates?title=${encodeURIComponent(`${PREFIX}ダンジョン飯 2巻`)}`)
      .expect(200);

    expect(res.body.candidates).toEqual([]);
  });

  it('limit は上限でクランプされる', async () => {
    for (let i = 1; i <= 7; i++) await seedContent(`${PREFIX}ダンジョン飯 ${i}巻`);

    const res = await request(buildApp())
      .get(
        `/api/carryover-candidates?title=${encodeURIComponent(`${PREFIX}ダンジョン飯 8巻`)}&limit=99`
      )
      .expect(200);

    expect(res.body.candidates).toHaveLength(5);
  });

  it('引き継げる値（出版社・プラットフォーム・サムネURL）を添えて返す', async () => {
    const platform = await db.platform.create({
      data: { name: `${PREFIX}DMM`, type: 'purchase' }
    });
    const publisher = await db.publisher.create({ data: { name: `${PREFIX}KADOKAWA` } });
    await seedContent(`${PREFIX}ダンジョン飯 1巻`, {
      platformId: platform.id,
      maturityRatingId: 'all',
      thumbnailPath: 'thumbs/1.jpg',
      contentPurchase: { create: { publisherId: publisher.id } }
    });

    const res = await request(buildApp())
      .get(`/api/carryover-candidates?title=${encodeURIComponent(`${PREFIX}ダンジョン飯 2巻`)}`)
      .expect(200);

    const candidate = res.body.candidates[0];
    expect(candidate.values.publisher).toEqual({ id: publisher.id, name: `${PREFIX}KADOKAWA` });
    expect(candidate.values.author).toBeNull();
    expect(candidate.values.platform).toEqual({ id: platform.id, type: 'purchase' });
    expect(candidate.values.maturityRatingId).toBe('all');
    expect(candidate.thumbnailUrl).toBe(`/api/media/${candidate.contentId}/thumbnail`);
  });

  it('サムネ未設定なら thumbnailUrl は null', async () => {
    await seedContent(`${PREFIX}ダンジョン飯 1巻`);

    const res = await request(buildApp())
      .get(`/api/carryover-candidates?title=${encodeURIComponent(`${PREFIX}ダンジョン飯 2巻`)}`)
      .expect(200);

    expect(res.body.candidates[0].thumbnailUrl).toBeNull();
  });

  it('視聴制限で見えない作品は候補に出ない', async () => {
    await seedContent(`${PREFIX}ダンジョン飯 1巻`, { maturityRatingId: 'r18' });
    const visibleId = await seedContent(`${PREFIX}ダンジョン飯 3巻`, { maturityRatingId: 'all' });

    const restricted = stubAuth({ role: 'user', allowedMaturityIds: ['all'], allowUnrated: false });
    const res = await request(buildApp(restricted))
      .get(`/api/carryover-candidates?title=${encodeURIComponent(`${PREFIX}ダンジョン飯 2巻`)}`)
      .expect(200);

    expect(res.body.candidates.map((c: { contentId: number }) => c.contentId)).toEqual([visibleId]);
  });

  // 索引の時点で制限作品を落とさないと、上位N件の枠を「返せない作品」に食われ、
  // 制限ユーザーだけ候補が目減りする（loadCarryoverValues 側の防御だけでは防げない）
  it('制限作品が上位を占めても、見える候補の件数が目減りしない', async () => {
    // R18 を新しく作る = 同点時の tie-break（createdAt 降順）で上位に来る
    await seedContent(`${PREFIX}ダンジョン飯 10巻`, { maturityRatingId: 'all' });
    await seedContent(`${PREFIX}ダンジョン飯 11巻`, { maturityRatingId: 'all' });
    await seedContent(`${PREFIX}ダンジョン飯 12巻`, { maturityRatingId: 'r18' });

    const restricted = stubAuth({ role: 'user', allowedMaturityIds: ['all'], allowUnrated: false });
    const res = await request(buildApp(restricted))
      .get(
        `/api/carryover-candidates?title=${encodeURIComponent(`${PREFIX}ダンジョン飯 13巻`)}&limit=2`
      )
      .expect(200);

    expect(res.body.candidates).toHaveLength(2);
  });

  it('削除済みとバリアント子は候補に出ない', async () => {
    const parentId = await seedContent(`${PREFIX}ダンジョン飯 1巻`);
    await seedContent(`${PREFIX}ダンジョン飯 4巻`, { deletedAt: new Date() });
    await seedContent(`${PREFIX}ダンジョン飯 5巻`, { parentContentId: parentId });

    const res = await request(buildApp())
      .get(`/api/carryover-candidates?title=${encodeURIComponent(`${PREFIX}ダンジョン飯 2巻`)}`)
      .expect(200);

    expect(res.body.candidates.map((c: { contentId: number }) => c.contentId)).toEqual([parentId]);
  });
});

// @vitest-environment node
/**
 * 鍵が無い採録に題名の似た作品を出す。**候補があるものだけ**返すのが要点で、
 * 「まだ作品を作っていない採録」（＝運用上の大多数）で一覧が埋まらないようにしている。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { resetTitleIndexCacheForTest } from '../titleCarryover/titleIndexCache';
import { findCandidatesFor } from './matchCandidates';

// content / platform を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test144.db');
const db = createDb(`file:${testDbPath}`);

let platformId: number;

async function seedCollected(externalId: string, title: string) {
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

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  const platform = await db.platform.create({ data: { name: 'サイトA', type: 'purchase' } });
  platformId = platform.id;
  // 索引は 60 秒キャッシュ。テストごとに作品を入れ替えるので毎回捨てる
  resetTitleIndexCacheForTest();
});

afterAll(async () => {
  await db.$disconnect();
});

describe('findCandidatesFor', () => {
  it('未紐付けの採録に対して、題名の似た作品を score 順で返す', async () => {
    const collected = await seedCollected('RJ01', '魔女の旅立ち 第1巻');
    const exact = await db.content.create({
      data: { title: '魔女の旅立ち', contentTypeId: 'manga' }
    });
    const loose = await db.content.create({
      data: { title: '魔女の旅立ち 完全版 特装版', contentTypeId: 'manga' }
    });

    const candidates = await findCandidatesFor(db, collected.id);

    expect(candidates).not.toBeNull();
    expect(candidates?.map((c) => c.contentId)).toContain(exact.id);
    expect(candidates?.map((c) => c.contentId)).toContain(loose.id);
    // score 降順で並ぶ（幹が近いほど高スコア）
    const scores = candidates?.map((c) => c.score) ?? [];
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('同じ鍵の作品が既にある採録は空配列', async () => {
    const collected = await seedCollected('RJ01', '魔女の旅立ち');
    await db.content.create({
      data: { title: '魔女の旅立ち', contentTypeId: 'manga', platformId, externalId: 'RJ01' }
    });

    const candidates = await findCandidatesFor(db, collected.id);

    expect(candidates).toEqual([]);
  });

  it('既に鍵を持つ作品は候補から外れる', async () => {
    const collected = await seedCollected('RJ02', '魔女の旅立ち');
    await db.content.create({
      data: { title: '魔女の旅立ち', contentTypeId: 'manga', platformId, externalId: 'OTHER' }
    });

    const candidates = await findCandidatesFor(db, collected.id);

    expect(candidates).toEqual([]);
  });

  it('存在しない採録は null を返す（呼び出し側の 404 の材料）', async () => {
    const candidates = await findCandidatesFor(db, 999999);

    expect(candidates).toBeNull();
  });
});

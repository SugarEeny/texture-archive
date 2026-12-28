// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { packFingerprint } from './audioBer';
import { scanDuplicates } from './scanDuplicates';
import type { AccessScope } from '../contentScope';

// 母集団が DB 全体なので専用 numbered DB。loadScanInputs と同型なので分けてある
const testDbPath = path.resolve(__dirname, '../../../prisma/test106.db');
const db = createDb(`file:${testDbPath}`);
const ADMIN: AccessScope = { userId: 'scan-test-user', isAdmin: true, allowedMaturityIds: null, allowUnrated: true };

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20260821);
const hash = (): string =>
  Array.from({ length: 16 }, () => Math.floor(rnd() * 16).toString(16)).join('');
const words = (seed: number): number[] => {
  const r = mulberry32(seed);
  return Array.from({ length: 300 }, () => (r() * 0x100000000) | 0);
};

async function makeWork(
  hashes: string[],
  opts: { kind?: string; contentTypeId?: string; platformId?: number | null } = {}
): Promise<number> {
  const c = await db.content.create({
    data: {
      title: 'scan',
      contentTypeId: opts.contentTypeId ?? 'manga',
      platformId: opts.platformId ?? null
    }
  });
  if (hashes.length > 0) {
    await db.contentFingerprint.createMany({
      data: hashes.map((h, ordinal) => ({
        contentId: c.id,
        kind: opts.kind ?? 'image',
        ordinal,
        hash: h
      }))
    });
  }
  return c.id;
}

beforeEach(async () => {
  await db.duplicateDismissal.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  for (const id of ['manga', 'video', 'voice']) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
  await db.platform.upsert({
    where: { id: 1 },
    create: { id: 1, name: 'DLsite', type: 'purchase' },
    update: {}
  });
  await db.platform.upsert({
    where: { id: 2 },
    create: { id: 2, name: 'FANZA', type: 'purchase' },
    update: {}
  });
});
afterAll(async () => {
  await db.$disconnect();
});

describe('scanDuplicates', () => {
  it('同じ指紋を持つ 2 作品をペアとして返す', async () => {
    const shared = Array.from({ length: 16 }, () => hash());
    const a = await makeWork(shared);
    const b = await makeWork(shared);
    await makeWork(Array.from({ length: 16 }, () => hash())); // 無関係

    const r = await scanDuplicates(db, { scope: ADMIN });
    expect(r.pairs).toHaveLength(1);
    expect([r.pairs[0].a, r.pairs[0].b].sort()).toEqual([a, b].sort());
    expect(r.pairs[0].verified).toBe(true);
    expect(r.pairs[0].ratio).toBe(1);
  });

  it('無関係な作品はペアにならない', async () => {
    await makeWork(Array.from({ length: 16 }, () => hash()));
    await makeWork(Array.from({ length: 16 }, () => hash()));
    expect((await scanDuplicates(db, { scope: ADMIN })).pairs).toHaveLength(0);
  });

  it('却下済みのペアは返さない', async () => {
    const shared = Array.from({ length: 16 }, () => hash());
    const a = await makeWork(shared);
    const b = await makeWork(shared);
    const [lo, hi] = a < b ? [a, b] : [b, a];
    await db.duplicateDismissal.create({ data: { contentIdA: lo, contentIdB: hi } });

    const r = await scanDuplicates(db, { scope: ADMIN });
    expect(r.pairs).toHaveLength(0);
    expect(r.stats.dismissedPairs).toBe(1);
  });

  it('種別が違えば突き合わせない', async () => {
    // 指紋の種別ごとに索引を分けているので、画像と動画は構造的に出会わない
    const shared = Array.from({ length: 16 }, () => hash());
    await makeWork(shared, { kind: 'image', contentTypeId: 'manga' });
    await makeWork(shared, { kind: 'video', contentTypeId: 'video' });
    expect((await scanDuplicates(db, { scope: ADMIN })).pairs).toHaveLength(0);
  });

  it('プラットフォームが違うペアが分かる（DLsite 版と FANZA 版の照合が目的）', async () => {
    const shared = Array.from({ length: 16 }, () => hash());
    await makeWork(shared, { platformId: 1 });
    await makeWork(shared, { platformId: 2 });
    const r = await scanDuplicates(db, { scope: ADMIN });
    expect(r.pairs[0].samePlatform).toBe(false);
  });

  it('音声はフル指紋の BER で精査する', async () => {
    const w = words(1);
    const reps = [...new Set(w)].sort((x, y) => (x >>> 0) - (y >>> 0)).slice(0, 16);
    const toHex = (v: number): string => (v >>> 0).toString(16).padStart(8, '0');

    const a = await makeWork(reps.map(toHex), { kind: 'audio', contentTypeId: 'voice' });
    const b = await makeWork(reps.map(toHex), { kind: 'audio', contentTypeId: 'voice' });
    for (const id of [a, b]) {
      await db.audioFingerprint.create({
        data: {
          contentId: id,
          fileIndex: 0,
          durationMs: 300_000,
          frameCount: w.length,
          fingerprint: packFingerprint(w)
        }
      });
    }

    const r = await scanDuplicates(db, { scope: ADMIN });
    expect(r.pairs).toHaveLength(1);
    expect(r.pairs[0].verified).toBe(true);
  });

  it('精査で落ちたペアは verified が false になる', async () => {
    // 1 点だけ共有していても、代表点の大半が違えば別作品
    const common = hash();
    const a = await makeWork([common, ...Array.from({ length: 15 }, () => hash())]);
    const b = await makeWork([common, ...Array.from({ length: 15 }, () => hash())]);
    expect(a).not.toBe(b);
    const r = await scanDuplicates(db, { scope: ADMIN });
    // 1 ブロックしか当たらないので候補にも上がらない（minHits）
    expect(r.pairs.filter((p) => p.verified)).toHaveLength(0);
  });

  it('確からしさの高い順に並ぶ', async () => {
    const s1 = Array.from({ length: 16 }, () => hash());
    await makeWork(s1);
    await makeWork(s1);
    const s2 = Array.from({ length: 16 }, () => hash());
    await makeWork(s2);
    await makeWork([...s2.slice(0, 10), ...Array.from({ length: 6 }, () => hash())]);

    const r = await scanDuplicates(db, { scope: ADMIN });
    const ratios = r.pairs.map((p) => p.ratio);
    expect([...ratios].sort((x, y) => y - x)).toEqual(ratios);
  });

  it('統計を返す（捨てた分を隠さない）', async () => {
    const shared = Array.from({ length: 16 }, () => hash());
    await makeWork(shared);
    await makeWork(shared);
    const r = await scanDuplicates(db, { scope: ADMIN });
    expect(r.stats.scannedWorks).toBe(2);
    expect(r.stats.fingerprintRows).toBeGreaterThan(0);
    expect(r.stats.candidatePairs).toBe(1);
    expect(r.stats.truncated).toBe(false);
    expect(r.stats.droppedBuckets).toBe(0);
  });

  it('上限で件数を絞れる', async () => {
    for (let i = 0; i < 3; i++) {
      const s = Array.from({ length: 16 }, () => hash());
      await makeWork(s);
      await makeWork(s);
    }
    const r = await scanDuplicates(db, { scope: ADMIN, limit: 2 });
    expect(r.pairs).toHaveLength(2);
  });

  it('作品が無くても落ちない', async () => {
    const r = await scanDuplicates(db, { scope: ADMIN });
    expect(r.pairs).toEqual([]);
    expect(r.stats.scannedWorks).toBe(0);
  });
});

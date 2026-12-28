// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import sharp from 'sharp';
import { createDb } from '../prismaClient';
import { persistFingerprints } from './persistFingerprints';
import { FINGERPRINT_VERSION } from '../duplicates/duplicateConstants';

// content を無条件 deleteMany するため専用 numbered DB
const testDbPath = path.resolve(__dirname, '../../../prisma/test105.db');
const db = createDb(`file:${testDbPath}`);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const noiseImage = (seed: number): Promise<Buffer> => {
  const w = 64;
  const r = mulberry32(seed);
  const px = Buffer.alloc(w * w * 3);
  for (let i = 0; i < w * w; i++) {
    const v = Math.floor(r() * 256);
    px[i * 3] = px[i * 3 + 1] = px[i * 3 + 2] = v;
  }
  return sharp(px, { raw: { width: w, height: w, channels: 3 } })
    .png()
    .toBuffer();
};
const words = (seed: number): number[] => {
  const r = mulberry32(seed);
  return Array.from({ length: 948 }, () => (r() * 0x100000000) | 0);
};
const deps = {
  extractFrame: (_f: string, ms: number) => noiseImage(ms + 1),
  runFpcalc: async () => ({ durationSec: 300, words: words(7) })
};

const TYPES = ['manga', 'cg', 'image', 'video', 'audio', 'voice', 'game', 'novel', 'files'];

async function make(contentTypeId: string): Promise<number> {
  const c = await db.content.create({
    data: { title: `d-${contentTypeId}`, contentTypeId, path: 'contents/other/1' }
  });
  if (contentTypeId === 'video' || contentTypeId === 'audio' || contentTypeId === 'voice') {
    await db.contentFile.create({
      data: { contentId: c.id, fileIndex: 0, fileName: 'a.bin', length: 300_000 }
    });
  } else {
    await db.imageMeta.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({
        contentId: c.id,
        fileIndex: 0,
        entryIndex: i,
        pHash64: (0x1234567890abcdefn + BigInt(i * 0x1111)).toString(16).padStart(16, '0'),
        pHash256: 'a'.repeat(64)
      }))
    });
  }
  return c.id;
}

beforeEach(async () => {
  await db.content.deleteMany();
  for (const id of TYPES) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
});
afterAll(async () => {
  await db.$disconnect();
});

describe('persistFingerprints', () => {
  it('画像系は画像の指紋を取る', async () => {
    for (const t of ['manga', 'cg', 'image']) {
      const id = await make(t);
      const r = await persistFingerprints(db, id, '/data', deps);
      expect(r.kind).toBe('image');
      expect(r.points).toBeGreaterThan(0);
      const rows = await db.contentFingerprint.findMany({ where: { contentId: id } });
      expect(rows.every((x) => x.kind === 'image')).toBe(true);
    }
  });

  it('動画は動画の指紋を取る', async () => {
    const id = await make('video');
    const r = await persistFingerprints(db, id, '/data', deps);
    expect(r.kind).toBe('video');
    const rows = await db.contentFingerprint.findMany({ where: { contentId: id } });
    expect(rows.every((x) => x.kind === 'video')).toBe(true);
  });

  it('音声系は音声の指紋を取る', async () => {
    for (const t of ['audio', 'voice']) {
      const id = await make(t);
      const r = await persistFingerprints(db, id, '/data', deps);
      expect(r.kind).toBe('audio');
      expect(await db.audioFingerprint.count({ where: { contentId: id } })).toBe(1);
    }
  });

  it('指紋を取れない種別は計算済みにだけする', async () => {
    // 版を立てないとバックフィルが毎回この作品を掴んでしまう
    for (const t of ['game', 'novel', 'files']) {
      const id = await make(t);
      const r = await persistFingerprints(db, id, '/data', deps);
      expect(r.kind).toBe('none');
      expect(r.points).toBe(0);
      const c = await db.content.findUnique({ where: { id } });
      expect(c!.fingerprintVersion).toBe(FINGERPRINT_VERSION);
    }
  });

  it('種別を変えて取り直すと古い指紋が残らない', async () => {
    const id = await make('manga');
    await persistFingerprints(db, id, '/data', deps);
    expect(await db.contentFingerprint.count({ where: { contentId: id } })).toBeGreaterThan(0);

    await db.content.update({ where: { id }, data: { contentTypeId: 'game' } });
    await persistFingerprints(db, id, '/data', deps);
    expect(await db.contentFingerprint.count({ where: { contentId: id } })).toBe(0);
  });

  it('存在しない作品なら何もしない', async () => {
    const r = await persistFingerprints(db, 999_999, '/data', deps);
    expect(r).toEqual({ kind: 'none', points: 0 });
  });
});

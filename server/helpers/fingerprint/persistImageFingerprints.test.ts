// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { persistImageFingerprints } from './persistImageFingerprints';
import { FINGERPRINT_VERSION, IMAGE_REPRESENTATIVE_LIMIT } from '../duplicates/duplicateConstants';

// content / imageMeta / contentFingerprint を deleteMany するため専用 numbered DB
const testDbPath = path.resolve(__dirname, '../../../prisma/test102.db');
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
const rnd = mulberry32(20260821);
const hash = (): string =>
  Array.from({ length: 16 }, () => Math.floor(rnd() * 16).toString(16)).join('');

async function makeContent(): Promise<number> {
  const c = await db.content.create({ data: { title: 'dup-fp', contentTypeId: 'manga' } });
  return c.id;
}

async function addPages(contentId: number, hashes: string[]): Promise<void> {
  await db.imageMeta.createMany({
    data: hashes.map((h, i) => ({
      contentId,
      fileIndex: 0,
      entryIndex: i,
      pHash64: h,
      pHash256: h.repeat(4)
    }))
  });
}

beforeEach(async () => {
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});

afterAll(async () => {
  await db.$disconnect();
});

describe('persistImageFingerprints', () => {
  it('ImageMeta から代表点を選んで保存する', async () => {
    const id = await makeContent();
    await addPages(
      id,
      Array.from({ length: 40 }, () => hash())
    );

    const r = await persistImageFingerprints(db, id);
    expect(r.points).toBe(IMAGE_REPRESENTATIVE_LIMIT);

    const rows = await db.contentFingerprint.findMany({ where: { contentId: id } });
    expect(rows).toHaveLength(IMAGE_REPRESENTATIVE_LIMIT);
    expect(rows.every((x) => x.kind === 'image')).toBe(true);
    // ordinal は 0..N-1 で連番
    expect([...rows.map((x) => x.ordinal)].sort((a, b) => a - b)).toEqual(
      Array.from({ length: IMAGE_REPRESENTATIVE_LIMIT }, (_, i) => i)
    );
  });

  it('由来のページを残す（根拠として画面に出す）', async () => {
    const id = await makeContent();
    await addPages(
      id,
      Array.from({ length: 20 }, () => hash())
    );
    await persistImageFingerprints(db, id);

    const rows = await db.contentFingerprint.findMany({ where: { contentId: id } });
    expect(rows.every((x) => x.fileIndex === 0)).toBe(true);
    expect(rows.every((x) => x.entryIndex !== null)).toBe(true);
  });

  it('縮退したページは保存しない', async () => {
    const id = await makeContent();
    await addPages(id, [
      '0000000000000000',
      'ffffffffffffffff',
      ...Array.from({ length: 5 }, () => hash())
    ]);

    const r = await persistImageFingerprints(db, id);
    expect(r.points).toBe(5);
    const rows = await db.contentFingerprint.findMany({ where: { contentId: id } });
    expect(rows.some((x) => x.hash === '0000000000000000')).toBe(false);
  });

  it('2 回呼んでも重複しない（冪等）', async () => {
    const id = await makeContent();
    await addPages(
      id,
      Array.from({ length: 20 }, () => hash())
    );

    await persistImageFingerprints(db, id);
    await persistImageFingerprints(db, id);
    const rows = await db.contentFingerprint.findMany({ where: { contentId: id } });
    expect(rows).toHaveLength(IMAGE_REPRESENTATIVE_LIMIT);
  });

  it('計算したことを Content に記録する', async () => {
    const id = await makeContent();
    await addPages(
      id,
      Array.from({ length: 20 }, () => hash())
    );
    await persistImageFingerprints(db, id);

    const c = await db.content.findUnique({ where: { id } });
    expect(c!.fingerprintVersion).toBe(FINGERPRINT_VERSION);
    expect(c!.fingerprintedAt).not.toBeNull();
  });

  it('ImageMeta が無くても計算済みとして記録する', async () => {
    // 0 点と「未計算」を区別しないと、バックフィルが同じ作品を掴み続ける
    const id = await makeContent();
    const r = await persistImageFingerprints(db, id);
    expect(r.points).toBe(0);

    const c = await db.content.findUnique({ where: { id } });
    expect(c!.fingerprintVersion).toBe(FINGERPRINT_VERSION);
  });

  it('全ページが縮退していても計算済みとして記録する', async () => {
    const id = await makeContent();
    await addPages(id, ['0000000000000000', 'ffffffffffffffff']);
    const r = await persistImageFingerprints(db, id);
    expect(r.points).toBe(0);
    const c = await db.content.findUnique({ where: { id } });
    expect(c!.fingerprintVersion).toBe(FINGERPRINT_VERSION);
  });

  it('他の作品の指紋を消さない', async () => {
    const a = await makeContent();
    const b = await makeContent();
    await addPages(
      a,
      Array.from({ length: 5 }, () => hash())
    );
    await addPages(
      b,
      Array.from({ length: 5 }, () => hash())
    );

    await persistImageFingerprints(db, a);
    await persistImageFingerprints(db, b);
    await persistImageFingerprints(db, a);

    expect(await db.contentFingerprint.count({ where: { contentId: b } })).toBe(5);
  });
});

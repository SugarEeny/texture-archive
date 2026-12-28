// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import sharp from 'sharp';
import { createDb } from '../prismaClient';
import { persistVideoFingerprints } from './persistVideoFingerprints';
import { FINGERPRINT_VERSION, IMAGE_REPRESENTATIVE_LIMIT } from '../duplicates/duplicateConstants';

// content を無条件 deleteMany するため専用 numbered DB。persist*Fingerprints は
// 3 ファイルとも同じ形なので、共有すると並列実行で互いのデータを消し合う
const testDbPath = path.resolve(__dirname, '../../../prisma/test103.db');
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
/** seed ごとに違う模様（dHash が縮退しない） */
const noiseImage = (seed: number): Promise<Buffer> => {
  const w = 64;
  const rnd = mulberry32(seed);
  const px = Buffer.alloc(w * w * 3);
  for (let i = 0; i < w * w; i++) {
    const v = Math.floor(rnd() * 256);
    px[i * 3] = px[i * 3 + 1] = px[i * 3 + 2] = v;
  }
  return sharp(px, { raw: { width: w, height: w, channels: 3 } })
    .png()
    .toBuffer();
};
/** 位置ごとに違う絵を返すスタブ */
const stub = (_f: string, ms: number): Promise<Buffer> => noiseImage(ms + 1);

async function makeVideo(
  files: { fileName: string; length: number | null }[],
  contentPath: string | null = 'contents/other/1'
) {
  const c = await db.content.create({
    data: { title: 'dup-video', contentTypeId: 'video', path: contentPath }
  });
  await db.contentFile.createMany({
    data: files.map((f, i) => ({
      contentId: c.id,
      fileIndex: i,
      fileName: f.fileName,
      length: f.length
    }))
  });
  return c.id;
}

beforeEach(async () => {
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });
});
afterAll(async () => {
  await db.$disconnect();
});

describe('persistVideoFingerprints', () => {
  it('動画 1 本から代表点を取って保存する', async () => {
    const id = await makeVideo([{ fileName: 'a.mp4', length: 600_000 }]);
    const r = await persistVideoFingerprints(db, id, '/data', stub);
    expect(r.points).toBe(IMAGE_REPRESENTATIVE_LIMIT);

    const rows = await db.contentFingerprint.findMany({ where: { contentId: id } });
    expect(rows.every((x) => x.kind === 'video')).toBe(true);
    // 位置を残す（根拠として画面に出す / 再現できるようにする）
    expect(rows.every((x) => x.posMs !== null && x.posMs > 0)).toBe(true);
    expect(rows.every((x) => x.fileIndex === 0)).toBe(true);
  });

  it('複数ファイルの作品では点数を按分する', async () => {
    // 分割された動画も 1 作品。全体を代表させたいので全ファイルから取る
    const id = await makeVideo([
      { fileName: 'a.mp4', length: 600_000 },
      { fileName: 'b.mp4', length: 600_000 }
    ]);
    const r = await persistVideoFingerprints(db, id, '/data', stub);
    expect(r.points).toBeLessThanOrEqual(IMAGE_REPRESENTATIVE_LIMIT);

    const rows = await db.contentFingerprint.findMany({ where: { contentId: id } });
    expect(new Set(rows.map((x) => x.fileIndex))).toEqual(new Set([0, 1]));
  });

  it('尺が分からないファイルは飛ばす', async () => {
    const id = await makeVideo([
      { fileName: 'a.mp4', length: null },
      { fileName: 'b.mp4', length: 600_000 }
    ]);
    await persistVideoFingerprints(db, id, '/data', stub);
    const rows = await db.contentFingerprint.findMany({ where: { contentId: id } });
    expect(rows.every((x) => x.fileIndex === 1)).toBe(true);
  });

  it('finalize 前（path が無い）なら 0 点だが計算済みにはしない', async () => {
    // まだファイルが置かれていないだけなので、後で必ず拾い直す必要がある
    const id = await makeVideo([{ fileName: 'a.mp4', length: 600_000 }], null);
    const r = await persistVideoFingerprints(db, id, '/data', stub);
    expect(r.points).toBe(0);
    const c = await db.content.findUnique({ where: { id } });
    expect(c!.fingerprintVersion).toBeNull();
  });

  it('抽出が全部失敗しても計算済みとして記録する', async () => {
    const id = await makeVideo([{ fileName: 'a.mp4', length: 600_000 }]);
    const r = await persistVideoFingerprints(db, id, '/data', () => {
      throw new Error('ffmpeg failed');
    });
    expect(r.points).toBe(0);
    const c = await db.content.findUnique({ where: { id } });
    expect(c!.fingerprintVersion).toBe(FINGERPRINT_VERSION);
  });

  it('2 回呼んでも重複しない', async () => {
    const id = await makeVideo([{ fileName: 'a.mp4', length: 600_000 }]);
    await persistVideoFingerprints(db, id, '/data', stub);
    await persistVideoFingerprints(db, id, '/data', stub);
    expect(await db.contentFingerprint.count({ where: { contentId: id } })).toBe(
      IMAGE_REPRESENTATIVE_LIMIT
    );
  });

  it('ファイルが 1 つも無ければ 0 点', async () => {
    const id = await makeVideo([]);
    expect((await persistVideoFingerprints(db, id, '/data', stub)).points).toBe(0);
  });
});

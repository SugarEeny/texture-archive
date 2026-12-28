// @vitest-environment node
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { extractVideoFingerprints } from './videoFingerprint';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** seed ごとに違う模様の画像。dHash が縮退しないよう十分な濃淡をつける */
const noiseImage = (seed: number): Promise<Buffer> => {
  const w = 64;
  const h = 64;
  const rnd = mulberry32(seed);
  const px = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const v = Math.floor(rnd() * 256);
    px[i * 3] = px[i * 3 + 1] = px[i * 3 + 2] = v;
  }
  return sharp(px, { raw: { width: w, height: h, channels: 3 } })
    .png()
    .toBuffer();
};

/** 一様な面。dHash は隣接差が出ないので全ビット 0 に潰れる */
const flatImage = (): Promise<Buffer> =>
  sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 200, b: 200 } } })
    .png()
    .toBuffer();

describe('extractVideoFingerprints', () => {
  it('相対位置ごとにフレームを取って dHash にする', async () => {
    const r = await extractVideoFingerprints('/x/a.mp4', 100_000, 16, (_f, ms) => noiseImage(ms));
    expect(r).toHaveLength(16);
    expect(r[0].posMs).toBe(5_000);
    expect(r[0].hash).toMatch(/^[0-9a-f]{16}$/);
    // 位置ごとに違う絵なのでハッシュも違う
    expect(new Set(r.map((x) => x.hash)).size).toBe(16);
  });

  it('抽出に失敗した位置は飛ばして続ける', async () => {
    // 数千本をバッチで回すので、1 本の 1 フレームで全体を止めない
    const r = await extractVideoFingerprints('/x/a.mp4', 100_000, 16, (_f, ms) => {
      if (ms < 30_000) throw new Error('ffmpeg failed');
      return noiseImage(ms);
    });
    expect(r.length).toBeGreaterThan(0);
    expect(r.length).toBeLessThan(16);
    expect(r.every((x) => x.posMs >= 30_000)).toBe(true);
  });

  it('全部失敗したら空を返す', async () => {
    const r = await extractVideoFingerprints('/x/a.mp4', 100_000, 16, () => {
      throw new Error('ffmpeg failed');
    });
    expect(r).toEqual([]);
  });

  it('縮退したフレームは採らない（黒画面・単色カット）', async () => {
    const r = await extractVideoFingerprints('/x/a.mp4', 100_000, 16, () => flatImage());
    expect(r).toEqual([]);
  });

  it('同じ絵が並ぶ動画では 1 点に畳む（静止画スライドショー）', async () => {
    // 畳まないと「16 点中 16 点一致」になり、別作品でも高スコアが出てしまう
    const r = await extractVideoFingerprints('/x/a.mp4', 100_000, 16, () => noiseImage(42));
    expect(r).toHaveLength(1);
    expect(r[0].posMs).toBe(5_000); // 最初に取れた位置を残す
  });

  it('尺が 0 以下なら何もしない', async () => {
    expect(await extractVideoFingerprints('/x/a.mp4', 0, 16, () => noiseImage(1))).toEqual([]);
  });

  it('デコードできない Buffer が返っても落ちない', async () => {
    const r = await extractVideoFingerprints('/x/a.mp4', 100_000, 16, () =>
      Promise.resolve(Buffer.from('not an image'))
    );
    expect(r).toEqual([]);
  });
});

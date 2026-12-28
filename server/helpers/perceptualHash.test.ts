// @vitest-environment node
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import {
  computeDHash64,
  computeDHash256,
  computeDHashPair,
  hammingDistanceHex
} from './perceptualHash';

// 単色画像を生成する
const solidImage = (w: number, h: number, r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();

// 左→右グラデーション画像（暗→明）を生成する
const makeGradientLtoR = (w: number, h: number): Promise<Buffer> => {
  const channels = 3;
  const pixels = Buffer.alloc(w * h * channels);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const intensity = Math.round((x / (w - 1)) * 255);
      const off = (y * w + x) * channels;
      pixels[off] = pixels[off + 1] = pixels[off + 2] = intensity;
    }
  }
  return sharp(pixels, { raw: { width: w, height: h, channels } })
    .png()
    .toBuffer();
};

// 右→左グラデーション画像（明→暗）を生成する
const makeGradientRtoL = (w: number, h: number): Promise<Buffer> => {
  const channels = 3;
  const pixels = Buffer.alloc(w * h * channels);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const intensity = Math.round(((w - 1 - x) / (w - 1)) * 255);
      const off = (y * w + x) * channels;
      pixels[off] = pixels[off + 1] = pixels[off + 2] = intensity;
    }
  }
  return sharp(pixels, { raw: { width: w, height: h, channels } })
    .png()
    .toBuffer();
};

// ---- hammingDistanceHex ----

describe('hammingDistanceHex', () => {
  it('同一文字列 → 0', () => {
    expect(hammingDistanceHex('00', '00')).toBe(0);
    expect(hammingDistanceHex('0000000000000000', '0000000000000000')).toBe(0);
  });

  it('全ビット反転 → バイト数 × 8', () => {
    expect(hammingDistanceHex('ff', '00')).toBe(8);
    expect(hammingDistanceHex('0000000000000000', 'ffffffffffffffff')).toBe(64);
  });

  it('半分のビットが異なる（0f vs f0）', () => {
    // 0b00001111 XOR 0b11110000 = 0b11111111 → 8 ビット差
    expect(hammingDistanceHex('0f', 'f0')).toBe(8);
  });

  it('大文字小文字を区別しない', () => {
    expect(hammingDistanceHex('AA', 'aa')).toBe(0);
    expect(hammingDistanceHex('FF', '00')).toBe(8);
  });

  it('長さ不一致 → Error をスロー', () => {
    expect(() => hammingDistanceHex('a', 'bb')).toThrow();
    expect(() => hammingDistanceHex('0000', '00')).toThrow();
  });
});

// ---- computeDHash64 ----

describe('computeDHash64', () => {
  it('戻り値は 16 桁 hex（小文字）', async () => {
    const buf = await solidImage(100, 100, 128, 128, 128);
    const hash = await computeDHash64(buf);
    expect(hash).toMatch(/^[0-9a-f]{16}$/);
  });

  it('同一 Buffer → 同一ハッシュ', async () => {
    const buf = await solidImage(200, 300, 50, 100, 150);
    const h1 = await computeDHash64(buf);
    const h2 = await computeDHash64(buf);
    expect(h1).toBe(h2);
  });

  it('単色画像（黒・白）→ 両方 0000000000000000（隣接差なし）', async () => {
    const black = await solidImage(256, 256, 0, 0, 0);
    const white = await solidImage(256, 256, 255, 255, 255);
    const hBlack = await computeDHash64(black);
    const hWhite = await computeDHash64(white);
    expect(hBlack).toBe('0000000000000000');
    expect(hWhite).toBe('0000000000000000');
  });

  it('左→右グラデーション vs 右→左グラデーション → 距離 64', async () => {
    const ltr = await makeGradientLtoR(256, 256);
    const rtl = await makeGradientRtoL(256, 256);
    const hLtr = await computeDHash64(ltr);
    const hRtl = await computeDHash64(rtl);
    expect(hammingDistanceHex(hLtr, hRtl)).toBe(64);
  });

  it('解像度違い・同一単色 → 距離 ≤ 3', async () => {
    const large = await solidImage(512, 512, 100, 150, 200);
    const small = await solidImage(128, 128, 100, 150, 200);
    const hLarge = await computeDHash64(large);
    const hSmall = await computeDHash64(small);
    expect(hammingDistanceHex(hLarge, hSmall)).toBeLessThanOrEqual(3);
  });
});

// ---- computeDHash256 ----

describe('computeDHash256', () => {
  it('戻り値は 64 桁 hex（小文字）', async () => {
    const buf = await solidImage(100, 100, 128, 128, 128);
    const hash = await computeDHash256(buf);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('同一 Buffer → 同一ハッシュ', async () => {
    const buf = await solidImage(200, 300, 50, 100, 150);
    const h1 = await computeDHash256(buf);
    const h2 = await computeDHash256(buf);
    expect(h1).toBe(h2);
  });

  it('単色画像 → 0 が 64 桁', async () => {
    const buf = await solidImage(256, 256, 255, 255, 255);
    const hash = await computeDHash256(buf);
    expect(hash).toBe('0'.repeat(64));
  });

  it('左→右グラデーション vs 右→左グラデーション → 距離 256', async () => {
    const ltr = await makeGradientLtoR(256, 256);
    const rtl = await makeGradientRtoL(256, 256);
    const hLtr = await computeDHash256(ltr);
    const hRtl = await computeDHash256(rtl);
    expect(hammingDistanceHex(hLtr, hRtl)).toBe(256);
  });

  it('解像度違い・同一単色 → 距離 ≤ 6', async () => {
    const large = await solidImage(512, 512, 100, 150, 200);
    const small = await solidImage(128, 128, 100, 150, 200);
    const hLarge = await computeDHash256(large);
    const hSmall = await computeDHash256(small);
    expect(hammingDistanceHex(hLarge, hSmall)).toBeLessThanOrEqual(6);
  });
});

// ---- computeDHashPair ----

describe('computeDHashPair', () => {
  it('単色画像 → 64/256 とも全ビット 0（隣接差が無い）', async () => {
    const buf = await solidImage(256, 256, 200, 200, 200);
    const { hash64, hash256 } = await computeDHashPair(buf);
    expect(hash64).toBe('0'.repeat(16));
    expect(hash256).toBe('0'.repeat(64));
  });

  it('左→右 vs 右→左グラデーション → 64/256 とも全ビット反転', async () => {
    const ltr = await makeGradientLtoR(256, 256);
    const rtl = await makeGradientRtoL(256, 256);
    const a = await computeDHashPair(ltr);
    const b = await computeDHashPair(rtl);
    expect(hammingDistanceHex(a.hash64, b.hash64)).toBe(64);
    expect(hammingDistanceHex(a.hash256, b.hash256)).toBe(256);
  });

  // デコードを共有する実装と、個別にデコードする実装が同じ結果を出すことを保証する。
  // 片方を変えたらこのテストが落ちるので、最適化の回帰検出になる
  it('個別に計算した場合と一致する', async () => {
    const ltr = await makeGradientLtoR(300, 200);
    const { hash64, hash256 } = await computeDHashPair(ltr);
    expect(hash64).toBe(await computeDHash64(ltr));
    expect(hash256).toBe(await computeDHash256(ltr));
  });

  it('同一 Buffer を 2 回渡すと同じ結果を返す', async () => {
    const buf = await solidImage(200, 300, 50, 100, 150);
    expect(await computeDHashPair(buf)).toEqual(await computeDHashPair(buf));
  });
});

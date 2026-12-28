// @vitest-environment node
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { resizePageBuffer } from './pageResize';

const makePng = (w: number, h: number): Promise<Buffer> =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 128, g: 64, b: 32 } } })
    .png()
    .toBuffer();

/** 2 コマの動く画像（コマごとに色を変える）。gif / webp は動く画像、tiff は複数ページ */
const makeTwoFrames = async (
  w: number,
  h: number,
  format: 'gif' | 'webp' | 'tiff' = 'gif'
): Promise<Buffer> => {
  const frame = (r: number) =>
    sharp({ create: { width: w, height: h, channels: 3, background: { r, g: 0, b: 0 } } })
      .png()
      .toBuffer();
  const frames = await Promise.all([frame(255), frame(0)]);
  return sharp(frames, { join: { animated: true } })
    .toFormat(format)
    .toBuffer();
};
const makeAnimatedGif = (w: number, h: number) => makeTwoFrames(w, h, 'gif');

describe('resizePageBuffer', () => {
  it('original は null を返す（変換なし）', async () => {
    const buf = await makePng(3000, 2000);
    const result = await resizePageBuffer(buf, 'original');
    expect(result).toBeNull();
  });

  it('light で長辺 > 2048 の画像は長辺 2048 以下の webp を返す', async () => {
    const buf = await makePng(4000, 3000);
    const result = await resizePageBuffer(buf, 'light');
    expect(result).not.toBeNull();
    const meta = await sharp(result!).metadata();
    expect(meta.format).toBe('webp');
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(2048);
  });

  it('light で長辺 ≤ 2048 の画像は null を返す（スキップ）', async () => {
    const buf = await makePng(1920, 1080);
    const result = await resizePageBuffer(buf, 'light');
    expect(result).toBeNull();
  });

  it('light で長辺ちょうど 2048 の画像も null を返す（境界値）', async () => {
    const buf = await makePng(2048, 1000);
    const result = await resizePageBuffer(buf, 'light');
    expect(result).toBeNull();
  });

  it('thumb で長辺 > 256 の画像は長辺 256 以下の webp を返す', async () => {
    const buf = await makePng(512, 384);
    const result = await resizePageBuffer(buf, 'thumb');
    expect(result).not.toBeNull();
    const meta = await sharp(result!).metadata();
    expect(meta.format).toBe('webp');
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(256);
  });

  it('thumb で長辺 ≤ 256 の画像は null を返す（スキップ）', async () => {
    const buf = await makePng(200, 150);
    const result = await resizePageBuffer(buf, 'thumb');
    expect(result).toBeNull();
  });

  it('light で長辺 > 2048 でも動く画像は null を返す（原寸のまま配信して動きを残す）', async () => {
    const buf = await makeAnimatedGif(3000, 100);
    const result = await resizePageBuffer(buf, 'light');
    expect(result).toBeNull();
  });

  it('thumb では動く画像も先頭のコマの webp に縮める（サムネ欄に大きな原寸を流さない）', async () => {
    const buf = await makeAnimatedGif(512, 64);
    const result = await resizePageBuffer(buf, 'thumb');
    expect(result).not.toBeNull();
    const meta = await sharp(result!).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.pages ?? 1).toBe(1);
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(256);
  });

  it('light で長辺 > 2048 のアニメーション WebP も null を返す', async () => {
    const buf = await makeTwoFrames(3000, 100, 'webp');
    expect((await sharp(buf).metadata()).pages).toBe(2);
    expect(await resizePageBuffer(buf, 'light')).toBeNull();
  });

  it('複数ページの TIFF は light でも webp に縮める（ブラウザが原寸を描けない）', async () => {
    const buf = await makeTwoFrames(3000, 100, 'tiff');
    expect((await sharp(buf).metadata()).pages).toBe(2);
    const result = await resizePageBuffer(buf, 'light');
    expect(result).not.toBeNull();
    expect((await sharp(result!).metadata()).format).toBe('webp');
  });
});

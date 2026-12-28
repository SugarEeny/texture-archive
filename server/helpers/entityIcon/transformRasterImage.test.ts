// @vitest-environment node
import { describe, it, expect } from 'vitest';
import sharp, { type Metadata } from 'sharp';
import { transformRasterImage } from './transformRasterImage';
import type { ImageImportTargetSettings } from '../appSettings/imageImportSchema';

const target = (
  resize: { enabled: boolean; maxSize?: number },
  webp: { enabled: boolean; quality?: number }
): ImageImportTargetSettings => ({
  resize: { enabled: resize.enabled, maxSize: resize.maxSize ?? 200 },
  webp: { enabled: webp.enabled, quality: webp.quality ?? 80 }
});

const OFF = target({ enabled: false }, { enabled: false });
const RESIZE = target({ enabled: true, maxSize: 200 }, { enabled: false });

/** 画素がばらつく画像（圧縮が効きにくく、品質差がサイズに出る） */
async function noisyPng(width: number, height: number, seed = 1): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  // 周期の無い疑似乱数（mulberry32）。規則的な模様だと PNG が効率よく縮み、品質比較にならない
  let s = seed;
  for (let i = 0; i < raw.length; i++) {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    raw[i] = (t ^ (t >>> 14)) & 0xff;
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

async function animatedGif(width: number, height: number, frames: number): Promise<Buffer> {
  const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffff00'];
  const pages = await Promise.all(
    Array.from({ length: frames }, (_, i) =>
      sharp({
        create: { width, height, channels: 3, background: colors[i % colors.length] }
      })
        .png()
        .toBuffer()
    )
  );
  return sharp(pages, { join: { animated: true } })
    .gif({ delay: pages.map(() => 100), loop: 0 })
    .toBuffer();
}

const longSide = (m: Metadata) => Math.max(m.width ?? 0, m.pageHeight ?? m.height ?? 0);

describe('transformRasterImage', () => {
  it('縮小で長辺が上限になる（同形式のまま）', async () => {
    const src = await noisyPng(600, 300);
    const out = await transformRasterImage(src, 'png', RESIZE);
    expect(out.format).toBe('png');
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe('png');
    expect(longSide(meta)).toBe(200);
  });

  it('keep のときは受け取ったバイト列そのもの', async () => {
    const src = await noisyPng(600, 300);
    const out = await transformRasterImage(src, 'png', OFF);
    expect(out.data).toBe(src);
    expect(out.format).toBe('png');
  });

  it('WebP の品質を下げると小さくなる', async () => {
    const src = await noisyPng(300, 300);
    const hi = await transformRasterImage(
      src,
      'png',
      target({ enabled: false }, { enabled: true, quality: 95 })
    );
    const lo = await transformRasterImage(
      src,
      'png',
      target({ enabled: false }, { enabled: true, quality: 20 })
    );
    expect(hi.format).toBe('webp');
    expect(lo.format).toBe('webp');
    expect(lo.data.length).toBeLessThan(hi.data.length);
  });

  it('アニメ gif を縮小してもフレーム数を保ち gif のまま', async () => {
    const src = await animatedGif(400, 200, 3);
    expect((await sharp(src, { animated: true }).metadata()).pages).toBe(3);
    const out = await transformRasterImage(src, 'gif', RESIZE);
    expect(out.format).toBe('gif');
    const meta = await sharp(out.data, { animated: true }).metadata();
    expect(meta.format).toBe('gif');
    expect(meta.pages).toBe(3);
    expect(longSide(meta)).toBe(200);
  });

  it('アニメ gif の WebP 化でフレーム数を保つ', async () => {
    const src = await noisyAnimatedGif();
    const out = await transformRasterImage(
      src,
      'gif',
      target({ enabled: false }, { enabled: true, quality: 50 })
    );
    expect(out.format).toBe('webp');
    const meta = await sharp(out.data, { animated: true }).metadata();
    expect(meta.pages).toBe(3);
  });

  it('WebP 化で大きくなる場合は元のバイト列のまま（keepIfLarger）', async () => {
    // 品質 1 の jpeg は極小で、品質 100 の WebP にするとはるかに大きくなる
    const src = await sharp(await noisyPng(200, 200, 7))
      .jpeg({ quality: 1 })
      .toBuffer();
    const out = await transformRasterImage(
      src,
      'jpeg',
      target({ enabled: false }, { enabled: true, quality: 100 })
    );
    expect(out.data).toBe(src);
    expect(out.format).toBe('jpeg');
  });

  it('EXIF の向きを反映する', async () => {
    // 幅 300 x 高さ 100 を「90 度回転」の向き(6)で保存 → 見た目は 100 x 300
    const src = await sharp({
      create: { width: 300, height: 100, channels: 3, background: '#336699' }
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const out = await transformRasterImage(
      src,
      'jpeg',
      target({ enabled: true, maxSize: 200 }, { enabled: false })
    );
    const meta = await sharp(out.data).metadata();
    expect(meta.width).toBeLessThan(meta.height ?? 0);
    expect(meta.height).toBe(200);
  });

  it('壊れた画像は 400', async () => {
    await expect(
      transformRasterImage(Buffer.from('not an image'), 'png', RESIZE)
    ).rejects.toMatchObject({ status: 400 });
  });
});

/** ノイズ入りの 3 フレーム gif（WebP 化で縮む程度の大きさ） */
async function noisyAnimatedGif(): Promise<Buffer> {
  const pages = await Promise.all([1, 2, 3].map((seed) => noisyPng(120, 120, seed)));
  return sharp(pages, { join: { animated: true } })
    .gif({ delay: [100, 100, 100], loop: 0 })
    .toBuffer();
}

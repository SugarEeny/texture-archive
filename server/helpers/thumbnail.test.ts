// @vitest-environment node
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { processThumbnail } from './thumbnail';
import { makeBmp24 } from '../test/fixtures/bmpFixtures';

/** ダミー JPEG バッファを生成する */
const makeJpeg = (w: number, h: number) =>
  sharp({
    create: { width: w, height: h, channels: 3, background: { r: 200, g: 100, b: 50 } }
  })
    .jpeg()
    .toBuffer();

/** ダミー PNG バッファを生成する */
const makePng = (w: number, h: number) =>
  sharp({
    create: { width: w, height: h, channels: 3, background: { r: 50, g: 150, b: 200 } }
  })
    .png()
    .toBuffer();

describe('processThumbnail', () => {
  it('JPEG 入力 → 出力フォーマットが WebP', async () => {
    const input = await makeJpeg(300, 300);
    const output = await processThumbnail(input);
    const meta = await sharp(output).metadata();
    expect(meta.format).toBe('webp');
  });

  it('PNG 入力 → 出力フォーマットが WebP', async () => {
    const input = await makePng(300, 300);
    const output = await processThumbnail(input);
    const meta = await sharp(output).metadata();
    expect(meta.format).toBe('webp');
  });

  it('横長大画像 (800×600) → 512×384 に縮小される', async () => {
    // 600 × (512/800) = 384
    const input = await makeJpeg(800, 600);
    const output = await processThumbnail(input);
    const meta = await sharp(output).metadata();
    expect(meta.width).toBe(512);
    expect(meta.height).toBe(384);
  });

  it('縦長大画像 (600×800) → 384×512 に縮小される', async () => {
    // 600 × (512/800) = 384
    const input = await makeJpeg(600, 800);
    const output = await processThumbnail(input);
    const meta = await sharp(output).metadata();
    expect(meta.width).toBe(384);
    expect(meta.height).toBe(512);
  });

  it('正方形大画像 (800×800) → 512×512 に縮小される', async () => {
    const input = await makeJpeg(800, 800);
    const output = await processThumbnail(input);
    const meta = await sharp(output).metadata();
    expect(meta.width).toBe(512);
    expect(meta.height).toBe(512);
  });

  it('小さい画像 (100×80) → 拡大されず 100×80 のまま', async () => {
    const input = await makeJpeg(100, 80);
    const output = await processThumbnail(input);
    const meta = await sharp(output).metadata();
    expect(meta.width).toBe(100);
    expect(meta.height).toBe(80);
  });

  it('512×512 ぴったり → 512×512 のまま', async () => {
    const input = await makeJpeg(512, 512);
    const output = await processThumbnail(input);
    const meta = await sharp(output).metadata();
    expect(meta.width).toBe(512);
    expect(meta.height).toBe(512);
  });

  it('BMP 入力（sharp は読めない）→ ffmpeg で PNG にして WebP が返る', async () => {
    const input = makeBmp24(20, 10);
    await expect(sharp(input).metadata()).rejects.toThrow(); // 前提: sharp 単体では読めない
    const output = await processThumbnail(input);
    const meta = await sharp(output).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(20);
    expect(meta.height).toBe(10);
  });

  it('壊れた BMP（先頭だけ BM）は ffmpeg が失敗しても例外で失敗する', async () => {
    await expect(processThumbnail(Buffer.from('BMxxxxxxxx'))).rejects.toThrow();
  });
});

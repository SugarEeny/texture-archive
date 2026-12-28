// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import {
  buildBmpFile,
  buildClipFile,
  buildPsdFile,
  renderPngFile,
  IMAGE_HEIGHT,
  IMAGE_WIDTH
} from './imageFiles';
import { readImageFileForSharp } from '../../server/helpers/renderedImage/readImageSource';
import { resetRenderedImageStoreForTest } from '../../server/helpers/renderedImage/renderedImageStore';
import { extractPsdLayers } from '../../server/helpers/psd/psdLayerExtractPipeline';
import {
  computeDHash256,
  computeDHashPair,
  hammingDistanceHex
} from '../../server/helpers/perceptualHash';

let tmpDir: string;

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-seed-imagefiles-'));
  resetRenderedImageStoreForTest();
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

async function write(name: string, buffer: Buffer): Promise<string> {
  const filePath = path.join(tmpDir, name);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

describe('image 形式の seed ファイル', () => {
  it('png は読み込み口で読め、寸法が 1200x900', async () => {
    const buf = await renderPngFile({ title: 'テスト & <題名>', index: 2, total: 5, seed: 's' });
    const src = await readImageFileForSharp(await write('a.png', buf));
    expect(src.mimeType).toBe('image/png');
    const meta = await sharp(src.buffer).metadata();
    expect([meta.width, meta.height]).toEqual([IMAGE_WIDTH, IMAGE_HEIGHT]);
  });

  it('psd は描画マスタで読め、レイヤーが 3 枚', async () => {
    const buf = await buildPsdFile({ title: 'ゲーム UI', index: 1, seed: 's' });
    const filePath = await write('a.psd', buf);
    const src = await readImageFileForSharp(filePath);
    expect([src.width, src.height]).toEqual([IMAGE_WIDTH, IMAGE_HEIGHT]);
    const result = await extractPsdLayers(filePath);
    expect(result.layers).toHaveLength(3);
  });

  it('clip は描画マスタで読め、寸法が取れる', async () => {
    const buf = await buildClipFile({ title: '開発日誌', index: 6, total: 10, seed: 's' });
    const src = await readImageFileForSharp(await write('a.clip', buf));
    expect([src.width, src.height]).toEqual([IMAGE_WIDTH, IMAGE_HEIGHT]);
  });

  it('同じ入力なら同じバイト列、添字が違えば別の dHash', async () => {
    const input = { title: 't', index: 1, total: 3, seed: 's' };
    const a = await renderPngFile(input);
    const b = await renderPngFile(input);
    expect(a.equals(b)).toBe(true);
    const hashes = new Set<string>();
    for (let index = 1; index <= 6; index++) {
      const png = await renderPngFile({ ...input, index });
      hashes.add((await computeDHashPair(png)).hash64.toString());
    }
    expect(hashes.size).toBeGreaterThanOrEqual(5);
  });

  // 同じ作品の画像どうしが近いと、差分グループの候補（dHash256 ≤ 80）に誤って組まれる。
  // seed の実データで 120 枚の素材集が 37 枚まとまったことがある
  it('同じ作品の画像どうしは dHash256 の距離が 80 を超える', async () => {
    const hashes = await Promise.all(
      Array.from({ length: 12 }, async (_, i) =>
        computeDHash256(
          await renderPngFile({ title: '素材集', index: i + 1, total: 12, seed: '素材集' })
        )
      )
    );
    let min = Infinity;
    for (let i = 0; i < hashes.length; i++) {
      for (let j = i + 1; j < hashes.length; j++) {
        min = Math.min(min, hammingDistanceHex(hashes[i], hashes[j]));
      }
    }
    expect(min).toBeGreaterThan(80);
  });

  // clip のプレビューを 1 枚目の png と同じ絵にすると、2 枚が差分グループに組まれる
  it('clip のプレビューは同じ作品の 1 枚目の png と別の絵', async () => {
    const png1 = await renderPngFile({ title: 't', index: 1, total: 6, seed: 's' });
    const clip6 = await buildClipFile({ title: 't', index: 6, total: 6, seed: 's' });
    const preview = await readImageFileForSharp(await write('c.clip', clip6));
    const previewPng = await sharp(preview.buffer).png().toBuffer();
    const distance = hammingDistanceHex(
      await computeDHash256(png1),
      await computeDHash256(previewPng)
    );
    expect(distance).toBeGreaterThan(80);
  });

  it('psd / clip も同じ入力なら同じバイト列', async () => {
    const psdA = await buildPsdFile({ title: 't', index: 1, seed: 's' });
    const psdB = await buildPsdFile({ title: 't', index: 1, seed: 's' });
    expect(psdA.equals(psdB)).toBe(true);
    const clipA = await buildClipFile({ title: 't', index: 2, total: 3, seed: 's' });
    const clipB = await buildClipFile({ title: 't', index: 2, total: 3, seed: 's' });
    expect(clipA.equals(clipB)).toBe(true);
  });
});

describe('buildBmpFile', () => {
  it('24bit 無圧縮の BMP（ヘッダーの大きさ・寸法が実体と一致し、同じ入力なら同じバイト列）', async () => {
    const input = { title: 't', index: 2, total: 3, seed: 's' };
    const bmp = await buildBmpFile(input);
    expect(bmp.subarray(0, 2).toString('ascii')).toBe('BM');
    expect(bmp.readUInt32LE(2)).toBe(bmp.length);
    expect(bmp.readInt32LE(18)).toBe(IMAGE_WIDTH);
    expect(bmp.readInt32LE(22)).toBe(IMAGE_HEIGHT);
    expect(bmp.readUInt16LE(28)).toBe(24);
    expect((await buildBmpFile(input)).equals(bmp)).toBe(true);
  });
});

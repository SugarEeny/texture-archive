// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { renderImageFile, pickCompositeFormat } from './renderImageFile';
import { RenderedImageError } from './renderedImageError';
import { buildPsdBuffer } from '../../test/fixtures/psdFixtures';
import {
  buildClipFile,
  buildClipChunk,
  buildCanvasPreviewSqlite
} from '../../test/fixtures/clipFixtures';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-renderimagefile-test-'));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

async function writeFile(name: string, buffer: Buffer): Promise<string> {
  const filePath = path.join(tmpDir, name);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

describe('pickCompositeFormat', () => {
  it('両辺が上限以内なら webp', () => {
    expect(pickCompositeFormat(4530, 3017)).toBe('webp');
    expect(pickCompositeFormat(16383, 16383)).toBe('webp');
  });

  it('いずれかの辺が上限（16383px）を超えたら png', () => {
    expect(pickCompositeFormat(16384, 100)).toBe('png');
    expect(pickCompositeFormat(100, 20000)).toBe('png');
  });
});

describe('renderImageFile（psd）', () => {
  it('小さな psd を WebP へ変換し、寸法が合成画像と一致する', async () => {
    const width = 4;
    const height = 3;
    const filePath = await writeFile('sample.psd', buildPsdBuffer({ width, height }));

    const result = await renderImageFile(filePath);

    expect(result.format).toBe('webp');
    expect(result.width).toBe(width);
    expect(result.height).toBe(height);
    const decoded = await sharp(result.buffer).metadata();
    expect(decoded.format).toBe('webp');
    expect(decoded.width).toBe(width);
    expect(decoded.height).toBe(height);
  });
});

describe('renderImageFile（clip）', () => {
  it('CanvasPreview の PNG をそのまま返す（再エンコードしない）', async () => {
    const png = await sharp({
      create: { width: 5, height: 6, channels: 3, background: { r: 10, g: 20, b: 30 } }
    })
      .png()
      .toBuffer();
    const sqlite = buildCanvasPreviewSqlite([
      { pwId: 1, imageData: png, imageWidth: 5, imageHeight: 6 }
    ]);
    const filePath = await writeFile(
      'sample.clip',
      buildClipFile({ chunks: [buildClipChunk('SQLi', sqlite)] })
    );

    const result = await renderImageFile(filePath);

    expect(result.format).toBe('png');
    expect(result.width).toBe(5);
    expect(result.height).toBe(6);
    expect(result.buffer.equals(png)).toBe(true);
  });
});

describe('renderImageFile（未対応拡張子）', () => {
  it('psd/clip 以外の拡張子は unsupported', async () => {
    const filePath = await writeFile('sample.txt', Buffer.from('not an image'));

    await expect(renderImageFile(filePath)).rejects.toMatchObject({ reason: 'unsupported' });
    await expect(renderImageFile(filePath)).rejects.toBeInstanceOf(RenderedImageError);
  });
});

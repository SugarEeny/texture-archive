// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { readClipPreview } from './clipPreview';
import { RenderedImageError } from '../renderedImage/renderedImageError';
import {
  buildClipFile,
  buildClipChunk,
  buildCanvasPreviewSqlite,
  buildSqliteWithoutCanvasPreviewTable
} from '../../test/fixtures/clipFixtures';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-clippreview-test-'));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

const makePng = (width: number, height: number, r: number): Promise<Buffer> =>
  sharp({ create: { width, height, channels: 3, background: { r, g: 0, b: 0 } } })
    .png()
    .toBuffer();

async function writeClip(buffer: Buffer): Promise<string> {
  const filePath = path.join(tmpDir, 'sample.clip');
  await fs.writeFile(filePath, buffer);
  return filePath;
}

describe('readClipPreview', () => {
  it('PNG と寸法が取れる', async () => {
    const png = await makePng(12, 20, 200);
    const sqlite = buildCanvasPreviewSqlite([
      { pwId: 1, imageData: png, imageWidth: 12, imageHeight: 20 }
    ]);
    const filePath = await writeClip(buildClipFile({ chunks: [buildClipChunk('SQLi', sqlite)] }));

    const result = await readClipPreview(filePath);

    expect(result.width).toBe(12);
    expect(result.height).toBe(20);
    expect(result.png.equals(png)).toBe(true);
  });

  it('複数行あれば _PW_ID 最小の行を返す', async () => {
    const pngSmallId = await makePng(3, 4, 10);
    const pngLargeId = await makePng(5, 6, 20);
    const sqlite = buildCanvasPreviewSqlite([
      { pwId: 5, imageData: pngLargeId, imageWidth: 5, imageHeight: 6 },
      { pwId: 2, imageData: pngSmallId, imageWidth: 3, imageHeight: 4 }
    ]);
    const filePath = await writeClip(buildClipFile({ chunks: [buildClipChunk('SQLi', sqlite)] }));

    const result = await readClipPreview(filePath);

    expect(result.width).toBe(3);
    expect(result.height).toBe(4);
    expect(result.png.equals(pngSmallId)).toBe(true);
  });

  it('CanvasPreview テーブルが無い場合は no-preview', async () => {
    const sqlite = buildSqliteWithoutCanvasPreviewTable();
    const filePath = await writeClip(buildClipFile({ chunks: [buildClipChunk('SQLi', sqlite)] }));

    await expect(readClipPreview(filePath)).rejects.toMatchObject({ reason: 'no-preview' });
    await expect(readClipPreview(filePath)).rejects.toBeInstanceOf(RenderedImageError);
  });

  it('CanvasPreview に行が無い場合は no-preview', async () => {
    const sqlite = buildCanvasPreviewSqlite([]);
    const filePath = await writeClip(buildClipFile({ chunks: [buildClipChunk('SQLi', sqlite)] }));

    await expect(readClipPreview(filePath)).rejects.toMatchObject({ reason: 'no-preview' });
  });

  it('ImageData が PNG シグネチャで始まらない場合は no-preview', async () => {
    const sqlite = buildCanvasPreviewSqlite([
      { pwId: 1, imageData: Buffer.from('not-a-png', 'ascii'), imageWidth: 1, imageHeight: 1 }
    ]);
    const filePath = await writeClip(buildClipFile({ chunks: [buildClipChunk('SQLi', sqlite)] }));

    await expect(readClipPreview(filePath)).rejects.toMatchObject({ reason: 'no-preview' });
  });

  it('CHNKSQLi が無い場合は no-preview（clipChunks からの伝播）', async () => {
    const filePath = await writeClip(
      buildClipFile({ chunks: [buildClipChunk('Head', Buffer.alloc(4))] })
    );

    await expect(readClipPreview(filePath)).rejects.toMatchObject({ reason: 'no-preview' });
  });

  it('CSFCHUNK で始まらない場合は corrupt（clipChunks からの伝播）', async () => {
    const filePath = await writeClip(
      buildClipFile({ corruptMagic: true, chunks: [buildClipChunk('SQLi', Buffer.alloc(4))] })
    );

    await expect(readClipPreview(filePath)).rejects.toMatchObject({ reason: 'corrupt' });
  });

  it('SQLi 本体が SQLite として開けない場合は corrupt', async () => {
    const filePath = await writeClip(
      buildClipFile({ chunks: [buildClipChunk('SQLi', Buffer.from('not a sqlite file', 'ascii'))] })
    );

    await expect(readClipPreview(filePath)).rejects.toMatchObject({ reason: 'corrupt' });
  });
});

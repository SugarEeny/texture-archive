// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { readImageFileForSharp, readPageImage } from './readImageSource';
import { resetRenderedImageStoreForTest } from './renderedImageStore';
import { buildPsdBuffer } from '../../test/fixtures/psdFixtures';
import type { PageLocation } from '../viewerPaging';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-readimagesource-test-'));
  resetRenderedImageStoreForTest();
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

async function writeFile(name: string, buffer: Buffer): Promise<string> {
  const filePath = path.join(tmpDir, name);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

describe('readImageFileForSharp', () => {
  it('jpg 等はファイルそのものを読み、拡張子から MIME を決める', async () => {
    const bytes = Buffer.from([1, 2, 3, 4]);
    const filePath = await writeFile('a.jpg', bytes);

    const result = await readImageFileForSharp(filePath);

    expect(result.buffer.equals(bytes)).toBe(true);
    expect(result.mimeType).toBe('image/jpeg');
    expect(result.width).toBeUndefined();
  });

  it('未知の拡張子は application/octet-stream にする', async () => {
    const filePath = await writeFile('a.xyz', Buffer.from([1]));

    const result = await readImageFileForSharp(filePath);

    expect(result.mimeType).toBe('application/octet-stream');
  });

  it('psd は描画マスタ（webp）を返す', async () => {
    const filePath = await writeFile('a.psd', buildPsdBuffer({ width: 4, height: 3 }));

    const result = await readImageFileForSharp(filePath);

    expect(result.mimeType).toBe('image/webp');
    expect(result.width).toBe(4);
    expect(result.height).toBe(3);
    // WebP のシグネチャ（RIFF....WEBP）を持つバイト列であることを確認する
    expect(result.buffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(result.buffer.subarray(8, 12).toString('ascii')).toBe('WEBP');
  });
});

describe('readPageImage', () => {
  it('entryIndex が null（image 作品の単体ファイル）なら absolutePath を読む', async () => {
    const bytes = Buffer.from([9, 8, 7]);
    const filePath = await writeFile('page1.png', bytes);
    const location: PageLocation = { fileIndex: 0, entryIndex: null, absolutePath: filePath };

    const result = await readPageImage(location);

    expect(result.buffer.equals(bytes)).toBe(true);
    expect(result.mimeType).toBe('image/png');
  });

  it('entryIndex が null でない（cbz/PDF）場合は例外にする', async () => {
    const location: PageLocation = {
      fileIndex: 0,
      entryIndex: 0,
      absolutePath: path.join(tmpDir, 'content.cbz')
    };

    await expect(readPageImage(location)).rejects.toThrow(/entryIndex/);
  });
});

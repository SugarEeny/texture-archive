// @vitest-environment node
/**
 * genSavedImages が jpg（sharp で直接読める画像）と psd/clip（サーバー描画が要る画像）を
 * fileIndex 順に 1 ファイル=1 ページとして yield すること、壊れた psd/clip はそのページだけ
 * スキップして後続を続けることを確認する（DB 不要・純粋にファイルシステムだけ触るテスト）。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { genSavedImages } from './imageGenerators';
import { buildPsdBuffer, patchColorMode } from '../../../test/fixtures/psdFixtures';
import {
  buildClipFile,
  buildClipChunk,
  buildCanvasPreviewSqlite
} from '../../../test/fixtures/clipFixtures';
import { logger } from '../../../helpers/logger';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-imageGenerators-test-'));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

async function writeFile(name: string, buffer: Buffer): Promise<void> {
  await fs.writeFile(path.join(tmpDir, name), buffer);
}

const makeJpeg = (): Promise<Buffer> =>
  sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 10, g: 20, b: 30 } } })
    .jpeg()
    .toBuffer();

async function makeClipBuffer(width: number, height: number): Promise<Buffer> {
  const png = await sharp({
    create: { width, height, channels: 3, background: { r: 1, g: 2, b: 3 } }
  })
    .png()
    .toBuffer();
  const sqlite = buildCanvasPreviewSqlite([
    { pwId: 1, imageData: png, imageWidth: width, imageHeight: height }
  ]);
  return buildClipFile({ chunks: [buildClipChunk('SQLi', sqlite)] });
}

describe('genSavedImages', () => {
  it('jpg + psd + clip のディレクトリで、fileIndex 順に 3 件が yield される', async () => {
    await writeFile('a.jpg', await makeJpeg());
    await writeFile('b.psd', buildPsdBuffer({ width: 5, height: 5 }));
    await writeFile('c.clip', await makeClipBuffer(6, 6));

    const entries = [];
    for await (const entry of genSavedImages(tmpDir)) entries.push(entry);

    expect(entries).toHaveLength(3);
    expect(entries.map((e) => e.filePath)).toEqual(['a.jpg', 'b.psd', 'c.clip']);
    expect(entries.map((e) => e.fileIndex)).toEqual([0, 1, 2]);
    expect(entries.every((e) => e.entryIndex === null)).toBe(true);
    expect(entries.every((e) => e.buffer.length > 0)).toBe(true);
  });

  it('壊れた psd は飛ばして続ける（登録処理は止めない）', async () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    // colorMode=9（Lab）は ag-psd 非対応 → RenderedImageError('unsupported')
    await writeFile('a.psd', patchColorMode(buildPsdBuffer({ width: 3, height: 3 }), 9));
    await writeFile('b.jpg', await makeJpeg());

    const entries = [];
    for await (const entry of genSavedImages(tmpDir)) entries.push(entry);

    expect(entries).toHaveLength(1);
    expect(entries[0].filePath).toBe('b.jpg');
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { decodePsdComposite, to8bitRgba, checkPsdHeaderForRendering } from './psdComposite';
import { _createCanvasCallCountForTest, _resetCreateCanvasCallCountForTest } from './agPsd';
import { RenderedImageError } from '../renderedImage/renderedImageError';
import { buildPsdBuffer, patchColorMode } from '../../test/fixtures/psdFixtures';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'ta-psdcomposite-test-'));
  _resetCreateCanvasCallCountForTest();
});

afterEach(async () => {
  await fsPromises.rm(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

async function writePsd(buffer: Buffer, name = 'sample.psd'): Promise<string> {
  const filePath = path.join(tmpDir, name);
  await fsPromises.writeFile(filePath, buffer);
  return filePath;
}

function makeRgba(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4 + 0] = (i * 7) % 256;
    data[i * 4 + 1] = (i * 13) % 256;
    data[i * 4 + 2] = (i * 29) % 256;
    data[i * 4 + 3] = 255;
  }
  return data;
}

describe('decodePsdComposite', () => {
  it('4x3 RGB の画素値がそのまま一致する', async () => {
    const width = 4;
    const height = 3;
    const rgba = makeRgba(width, height);
    const filePath = await writePsd(buildPsdBuffer({ width, height, rgba }));

    const result = await decodePsdComposite(filePath);

    expect(result.width).toBe(width);
    expect(result.height).toBe(height);
    expect(Array.from(result.data)).toEqual(Array.from(rgba));
  });

  it('透明を含む psd で alpha を保つ', async () => {
    // alpha は 0（透明）/ 255（不透明）の二値にする。ag-psd は書き込み時、
    // 0 と 255 以外の alpha（半透明）に対して「white matte を足す/剥がす」補正
    // （Photoshop の合成画像保存互換のための仕様）を整数演算で行うため、
    // 半透明ピクセルは RGB が丸め誤差で ±数程度ずれる（ag-psd 側の既知の非可逆性であり、
    // このヘルパの読み出し自体の不整合ではない）。二値なら補正が適用されず厳密一致する
    const width = 4;
    const height = 3;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4 + 0] = (i * 17) % 256;
      rgba[i * 4 + 1] = (i * 31) % 256;
      rgba[i * 4 + 2] = (i * 53) % 256;
      rgba[i * 4 + 3] = i % 2 === 0 ? 255 : 0;
    }
    const filePath = await writePsd(buildPsdBuffer({ width, height, rgba }));

    const result = await decodePsdComposite(filePath);

    expect(Array.from(result.data)).toEqual(Array.from(rgba));
  });

  it('hasRealMergedData=false の場合は no-composite', async () => {
    const filePath = await writePsd(
      buildPsdBuffer({ width: 2, height: 2, hasRealMergedData: false })
    );

    await expect(decodePsdComposite(filePath)).rejects.toMatchObject({ reason: 'no-composite' });
    await expect(decodePsdComposite(filePath)).rejects.toBeInstanceOf(RenderedImageError);
  });

  it('色モードバイトを 9（Lab）に書き換えると unsupported', async () => {
    const buffer = patchColorMode(buildPsdBuffer({ width: 2, height: 2 }), 9);
    const filePath = await writePsd(buffer);

    await expect(decodePsdComposite(filePath)).rejects.toMatchObject({ reason: 'unsupported' });
  });

  it('途中で切れている psd は corrupt', async () => {
    const buffer = buildPsdBuffer({ width: 4, height: 4 });
    // 見出し（26B）は残し、以降の画像データ本体まで切り落として読み込み時に例外を起こす
    const truncated = buffer.subarray(0, Math.floor(buffer.length / 2));
    const filePath = await writePsd(Buffer.from(truncated));

    await expect(decodePsdComposite(filePath)).rejects.toMatchObject({ reason: 'corrupt' });
  });

  it('見出しの画素数が上限を超える場合は、ファイル全体を読む前に too-large になる', async () => {
    const width = 4;
    const height = 3;
    const filePath = await writePsd(buildPsdBuffer({ width, height }));
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');

    await expect(
      decodePsdComposite(filePath, { maxPixels: width * height - 1 })
    ).rejects.toMatchObject({ reason: 'too-large' });
    expect(readFileSpy).not.toHaveBeenCalled();
  });

  it('ファイルサイズが上限を超える場合も too-large になる', async () => {
    const filePath = await writePsd(buildPsdBuffer({ width: 2, height: 2 }));

    await expect(decodePsdComposite(filePath, { maxFileBytes: 1 })).rejects.toMatchObject({
      reason: 'too-large'
    });
  });

  it('decode 中に canvas スタブ（createCanvas）は一度も呼ばれない', async () => {
    const filePath = await writePsd(buildPsdBuffer({ width: 3, height: 3 }));

    await decodePsdComposite(filePath);

    expect(_createCanvasCallCountForTest()).toBe(0);
  });
});

describe('checkPsdHeaderForRendering', () => {
  it('対応フォーマット（RGB）は header を返す（ファイル全体は読まない）', async () => {
    const width = 4;
    const height = 3;
    const filePath = await writePsd(buildPsdBuffer({ width, height }));
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');

    const header = await checkPsdHeaderForRendering(filePath);

    expect(header.width).toBe(width);
    expect(header.height).toBe(height);
    expect(readFileSpy).not.toHaveBeenCalled();
  });

  it('色モードバイトを 4（CMYK）に書き換えると unsupported', async () => {
    const buffer = patchColorMode(buildPsdBuffer({ width: 2, height: 2 }), 4);
    const filePath = await writePsd(buffer);

    await expect(checkPsdHeaderForRendering(filePath)).rejects.toMatchObject({
      reason: 'unsupported'
    });
  });

  it('画素数が上限を超える場合は too-large', async () => {
    const width = 4;
    const height = 3;
    const filePath = await writePsd(buildPsdBuffer({ width, height }));

    await expect(
      checkPsdHeaderForRendering(filePath, { maxPixels: width * height - 1 })
    ).rejects.toMatchObject({ reason: 'too-large' });
  });

  it('ファイルサイズが上限を超える場合も too-large', async () => {
    const filePath = await writePsd(buildPsdBuffer({ width: 2, height: 2 }));

    await expect(checkPsdHeaderForRendering(filePath, { maxFileBytes: 1 })).rejects.toMatchObject({
      reason: 'too-large'
    });
  });
});

describe('to8bitRgba', () => {
  it('16bit（Uint16Array）の合成データを 8bit へ変換する', () => {
    const data = new Uint16Array([0, 65535, 32768, 256]);

    const result = to8bitRgba(data);

    expect(Array.from(result)).toEqual([0, 255, 128, 1]);
  });

  it('8bit（Uint8ClampedArray）はそのまま返す', () => {
    const data = new Uint8ClampedArray([1, 2, 3, 4]);

    const result = to8bitRgba(data);

    expect(result).toBe(data);
  });
});

// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { writePsdBuffer } from 'ag-psd';
import type { Psd } from 'ag-psd';
import { extractPsdLayers } from './psdLayerExtractPipeline';
import { _createCanvasCallCountForTest, _resetCreateCanvasCallCountForTest } from './agPsd';
import { RenderedImageError } from '../renderedImage/renderedImageError';
import { patchColorMode, buildLayeredPsdBuffer } from '../../test/fixtures/psdFixtures';

/** グループにラスタマスクが付いた最小の psd を作る（psd-zoo にはこの組み合わせの
 * 実物が無いため、手順8の groupMasks 出力を確かめるためだけに合成する） */
function buildGroupWithMaskPsdBuffer(): Buffer {
  const maskData = new Uint8ClampedArray(2 * 2 * 4);
  for (let p = 0; p < 4; p++) {
    const v = p < 2 ? 255 : 0; // 上半分=255（素通し）、下半分=0（隠す）
    maskData[p * 4] = v;
    maskData[p * 4 + 1] = v;
    maskData[p * 4 + 2] = v;
    maskData[p * 4 + 3] = 255;
  }
  const leafData = new Uint8ClampedArray(4 * 4 * 4);
  for (let p = 0; p < 16; p++) {
    leafData[p * 4] = 200;
    leafData[p * 4 + 1] = 100;
    leafData[p * 4 + 2] = 50;
    leafData[p * 4 + 3] = 255;
  }
  const psd: Psd = {
    width: 4,
    height: 4,
    imageData: { width: 4, height: 4, data: new Uint8ClampedArray(4 * 4 * 4).fill(180) },
    children: [
      {
        name: 'leaf',
        left: 0,
        top: 0,
        right: 4,
        bottom: 4,
        imageData: { width: 4, height: 4, data: leafData }
      },
      {
        name: 'group',
        left: 0,
        top: 0,
        right: 4,
        bottom: 4,
        mask: {
          left: 0,
          top: 0,
          right: 2,
          bottom: 2,
          imageData: { width: 2, height: 2, data: maskData }
        },
        children: [
          {
            name: 'child',
            left: 0,
            top: 0,
            right: 4,
            bottom: 4,
            imageData: { width: 4, height: 4, data: leafData }
          }
        ]
      }
    ]
  };
  return writePsdBuffer(psd, { generateThumbnail: false });
}

const FIXTURE_ROOT = path.resolve(__dirname, '../../test/fixtures/psd-zoo');
const SAMPLE_PSD = path.join(FIXTURE_ROOT, 'group', 'nested_groups.psd');

beforeEach(() => {
  _resetCreateCanvasCallCountForTest();
});
afterEach(() => {
  _resetCreateCanvasCallCountForTest();
});

describe('extractPsdLayers', () => {
  it('CMYK（見出しのカラーモード=4）は unsupported で、ファイル全体を読む前に失敗する', async () => {
    const buffer = await fs.readFile(SAMPLE_PSD);
    const patched = patchColorMode(buffer, 4);
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-psdlayerextract-test-'));
    const tmpPath = path.join(tmpDir, 'cmyk.psd');
    await fs.writeFile(tmpPath, patched);
    try {
      await expect(extractPsdLayers(tmpPath)).rejects.toMatchObject({ reason: 'unsupported' });
      await expect(extractPsdLayers(tmpPath)).rejects.toBeInstanceOf(RenderedImageError);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('抽出中に canvas スタブ（createCanvas）は一度も呼ばれない', async () => {
    await extractPsdLayers(SAMPLE_PSD);
    expect(_createCanvasCallCountForTest()).toBe(0);
  });

  it('木・レイヤー画素・S・PS・サムネイルを返す', async () => {
    const result = await extractPsdLayers(SAMPLE_PSD);

    expect(result.width).toBeGreaterThan(0);
    expect(result.height).toBeGreaterThan(0);
    expect(result.nodes.length).toBeGreaterThan(0);
    expect(result.layers.length).toBeGreaterThan(0);

    const savedMeta = await sharp(result.saved).metadata();
    expect(savedMeta.width).toBe(result.width);
    expect(savedMeta.height).toBe(result.height);

    const mergedMeta = await sharp(result.merged).metadata();
    expect(mergedMeta.width).toBe(result.width);
    expect(mergedMeta.height).toBe(result.height);

    const thumbsMeta = await sharp(result.thumbs).metadata();
    expect(thumbsMeta.format).toBe('webp');
    expect(result.thumbsColumns).toBeGreaterThan(0);

    for (const layer of result.layers) {
      const meta = await sharp(layer.png).metadata();
      expect(meta.width).toBe(layer.width);
      expect(meta.height).toBe(layer.height);
    }
  });

  it('原寸が2048以下（psd-zoo）のときはキャンバスサイズが原寸と一致する（縮小が起きない）', async () => {
    // group/nested_groups.psd の原寸は 200x200（group/README.md のプレビュー一覧準拠）
    const result = await extractPsdLayers(SAMPLE_PSD);
    expect(result.width).toBe(200);
    expect(result.height).toBe(200);
  });

  it('renderable:false（調整レイヤー）のノードは layers に含めない', async () => {
    const result = await extractPsdLayers(path.join(FIXTURE_ROOT, 'adjustment', 'brightness.psd'));
    const adjustmentNode = result.nodes.find((n) => n.kind === 'layer' && !n.renderable);
    expect(adjustmentNode).toBeDefined();
    const hasLayerForAdjustment = result.layers.some((l) => l.id === adjustmentNode!.id);
    expect(hasLayerForAdjustment).toBe(false);
  });

  it('原寸が2048超のときは実際に縮小が起きる（psd-zoo は全て2048以下のため、この経路は合成 psd でしか踏めない）', async () => {
    // 手順7c-2: メイン縮尺（長辺2048）・サムネ作業縮尺（長辺256）のどちらも
    // sharp の実縮小（同一サイズskip分岐ではない方）を通ることを確認する
    const nativeWidth = 300;
    const nativeHeight = 200;
    const buffer = buildLayeredPsdBuffer({
      width: 2200,
      height: 1300,
      layers: [
        { name: '左上', left: 0, top: 0, width: nativeWidth, height: nativeHeight },
        { name: '右下', left: 1900, top: 1050, width: 250, height: 200 }
      ]
    });
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-psdlayerextract-resize-test-'));
    const tmpPath = path.join(tmpDir, 'oversized.psd');
    try {
      await fs.writeFile(tmpPath, buffer);
      const result = await extractPsdLayers(tmpPath);

      // ページの長辺（幅2200）が EXTRACT_LONG_EDGE=2048 に縮む
      expect(result.width).toBe(2048);
      expect(result.height).toBeLessThan(1300);
      expect(Math.max(result.width, result.height)).toBe(2048);

      const layer = result.layers.find((l) => l.width < nativeWidth && l.height < nativeHeight);
      expect(layer, '原寸未満に縮小された葉が少なくとも1つあるはず').toBeDefined();

      const savedMeta = await sharp(result.saved).metadata();
      expect(savedMeta.width).toBe(result.width);
      expect(savedMeta.height).toBe(result.height);

      // サムネ作業縮尺（長辺256）でも実縮小になっているはず
      const thumbsMeta = await sharp(result.thumbs).metadata();
      expect(thumbsMeta.format).toBe('webp');
      expect(result.thumbsColumns).toBeGreaterThan(0);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('マスクを持つグループは groupMasks にグレースケール PNG として積む（手順8が保存する）', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-psdlayerextract-groupmask-test-'));
    const tmpPath = path.join(tmpDir, 'group-with-mask.psd');
    try {
      await fs.writeFile(tmpPath, buildGroupWithMaskPsdBuffer());
      const result = await extractPsdLayers(tmpPath);

      const groupNode = result.nodes.find((n) => n.kind === 'group');
      expect(groupNode).toBeDefined();
      expect(result.groupMasks.length).toBe(1);
      const groupMask = result.groupMasks[0];
      expect(groupMask.id).toBe(groupNode!.id);
      expect(groupMask.width).toBe(2);
      expect(groupMask.height).toBe(2);
      expect(groupMask.png).not.toBeNull();

      const meta = await sharp(groupMask.png!).metadata();
      expect(meta.width).toBe(2);
      expect(meta.height).toBe(2);
      // グレースケール（1ch）で保存されているはず
      expect(meta.channels).toBe(1);

      // マスクの中身（上半分=255=素通し、下半分=0=隠す）がそのまま保存されている
      // （sharp は .raw() だけだと grayscale PNG も 3ch に展開するため、デコード側も
      // .toColourspace('b-w') が要る — 手順8の読み出し実装もこれに合わせる）
      const raw = await sharp(groupMask.png!).toColourspace('b-w').raw().toBuffer();
      expect([...raw]).toEqual([255, 255, 0, 0]);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('マスクの無いグループは groupMasks に含めない', async () => {
    const result = await extractPsdLayers(SAMPLE_PSD);
    expect(result.groupMasks.length).toBe(0);
  });
});

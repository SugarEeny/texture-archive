// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import {
  getPsdLayerComposite,
  PsdLayerFlipError,
  resetPsdLayerCompositeForTest,
  _compositeCacheSizeForTest
} from './psdLayerComposite';
import { getPsdLayerTree, mergedPngPath, resetPsdLayerStoreForTest } from './psdLayerStore';
import { resetPsdLayerModelCacheForTest } from './psdLayerModelCache';
import { resetRenderedImageStoreForTest } from '../renderedImage/renderedImageStore';
import { withRenderSemaphore, resetRenderSemaphoreForTest } from '../renderedImage/renderSemaphore';
import { buildLayeredPsdBuffer } from '../../test/fixtures/psdFixtures';

const FIXTURE_PSD = path.resolve(__dirname, '../../test/fixtures/psd-zoo/group/empty_group.psd');

let tmpDir: string;
let absPath: string;

beforeEach(async () => {
  resetPsdLayerCompositeForTest();
  resetPsdLayerModelCacheForTest();
  resetPsdLayerStoreForTest();
  resetRenderedImageStoreForTest();
  resetRenderSemaphoreForTest();
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-psdlayercomposite-test-'));
  absPath = path.join(tmpDir, 'sample.psd');
  await fs.copyFile(FIXTURE_PSD, absPath);
});

afterEach(async () => {
  resetPsdLayerCompositeForTest();
  resetPsdLayerModelCacheForTest();
  resetPsdLayerStoreForTest();
  resetRenderedImageStoreForTest();
  resetRenderSemaphoreForTest();
  await fs.rm(tmpDir, { recursive: true, force: true });
});

function fillColor(width: number, height: number, [r, g, b, a]: number[]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    data[p * 4] = r;
    data[p * 4 + 1] = g;
    data[p * 4 + 2] = b;
    data[p * 4 + 3] = a;
  }
  return data;
}

/** 背景（常に表示）+ 隠れたオーバーレイ（左上の一部だけ）を持つ psd を作る。
 * PS（統合画像）は保存時の状態（オーバーレイ非表示）を表すため背景色で塗る */
async function buildHiddenOverlayPsd(): Promise<{ absPath: string; overlayName: string }> {
  const width = 100;
  const height = 100;
  const bgColor = [200, 50, 50, 255];
  const overlayColor = [50, 50, 200, 255];
  const overlayName = '隠れているオーバーレイ';
  const buffer = buildLayeredPsdBuffer({
    width,
    height,
    mergedRgba: fillColor(width, height, bgColor),
    layers: [
      { name: '背景', left: 0, top: 0, width, height, rgba: fillColor(width, height, bgColor) },
      {
        name: overlayName,
        left: 10,
        top: 10,
        width: 30,
        height: 30,
        rgba: fillColor(30, 30, overlayColor),
        hidden: true
      }
    ]
  });
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-psdlayercomposite-hidden-'));
  const p = path.join(tmp, 'hidden-overlay.psd');
  await fs.writeFile(p, buffer);
  return { absPath: p, overlayName };
}

describe('getPsdLayerComposite', () => {
  it('反転が空だと PsdLayerFlipError(empty) を投げる', async () => {
    await expect(getPsdLayerComposite(absPath, new Set())).rejects.toBeInstanceOf(
      PsdLayerFlipError
    );
    await expect(getPsdLayerComposite(absPath, new Set())).rejects.toMatchObject({
      reason: 'empty'
    });
  });

  it('木に無い id を含む反転は PsdLayerFlipError(unknown-id) を投げる', async () => {
    // layerFlips.ts の MAX_BITS(4096) 未満だが、このモデルには存在しない id
    const unknownId = 4000;
    await expect(getPsdLayerComposite(absPath, new Set([unknownId]))).rejects.toBeInstanceOf(
      PsdLayerFlipError
    );
    await expect(getPsdLayerComposite(absPath, new Set([unknownId]))).rejects.toMatchObject({
      reason: 'unknown-id'
    });
  });

  it('同じ反転集合の2回目はキャッシュを返す（再合成しない・同じ参照）', async () => {
    const layers = await getPsdLayerTree(absPath);
    const anyId = layers.nodes[0]!.id;

    const first = await getPsdLayerComposite(absPath, new Set([anyId]));
    expect(_compositeCacheSizeForTest()).toBe(1);
    const second = await getPsdLayerComposite(absPath, new Set([anyId]));
    expect(second).toBe(first);
    expect(_compositeCacheSizeForTest()).toBe(1);
  });

  it('待ち行列にいる間に signal が中断されると合成を実行しない', async () => {
    const layers = await getPsdLayerTree(absPath);
    const anyId = layers.nodes[0]!.id;
    // 内部モデルを先に載せておく（セマフォの争いを合成ステップだけに絞る）
    await getPsdLayerComposite(absPath, new Set([anyId]));
    resetPsdLayerCompositeForTest(); // 合成結果キャッシュだけ消し、内部モデルは残す

    let releaseBlocker: () => void = () => {};
    const blocker = new Promise<void>((resolve) => {
      releaseBlocker = resolve;
    });
    const occupying = withRenderSemaphore(() => blocker);

    const controller = new AbortController();
    const promise = getPsdLayerComposite(absPath, new Set([anyId]), { signal: controller.signal });
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(_compositeCacheSizeForTest()).toBe(0);

    releaseBlocker();
    await occupying;
  });

  it('反転→差分転写: 隠れていたレイヤーを表示に反転すると、その範囲だけ変わり他は PS と一致する', async () => {
    const { absPath: hiddenAbsPath, overlayName } = await buildHiddenOverlayPsd();
    try {
      const layers = await getPsdLayerTree(hiddenAbsPath);
      const overlayNode = layers.nodes.find((n) => n.name === overlayName);
      expect(overlayNode).toBeDefined();

      // PS は自前パイプラインが保存した merged.png（psd 内の統合画像。ロスレス）を使う。
      // renderedImageStore の描画マスタ（ビューアー用、WebP q90=非可逆）と比べると
      // 圧縮由来のノイズが混ざるため、getPsdLayerComposite が内部で使うのと同じ merged.png
      // を直接比較対象にする
      const psRaw = await sharp(mergedPngPath(layers))
        .raw()
        .ensureAlpha()
        .toBuffer({ resolveWithObject: true });

      const composite = await getPsdLayerComposite(hiddenAbsPath, new Set([overlayNode!.id]));
      const outRaw = await sharp(composite)
        .raw()
        .ensureAlpha()
        .toBuffer({ resolveWithObject: true });

      expect(outRaw.info.width).toBe(psRaw.info.width);
      expect(outRaw.info.height).toBe(psRaw.info.height);

      const width = outRaw.info.width;
      const height = outRaw.info.height;
      const overlayBox = { left: 10, top: 10, width: 30, height: 30 };

      // 出力は WebP（非可逆）のため、隣接色との境界（overlay の縁）にごく少量の
      // 圧縮ノイズが乗る。ここでは「範囲外にはほとんど変化が無い」ことを統計的に見る
      // （境界からの距離で厳密に切り分けようとすると WebP のブロック境界の位置次第で
      // 揺れるため、個々の画素の位置には依存しない基準にする）
      let changedInsideCount = 0;
      let changedOutsideCount = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          const diff =
            Math.abs(outRaw.data[i] - psRaw.data[i]) +
            Math.abs(outRaw.data[i + 1] - psRaw.data[i + 1]) +
            Math.abs(outRaw.data[i + 2] - psRaw.data[i + 2]) +
            Math.abs(outRaw.data[i + 3] - psRaw.data[i + 3]);
          if (diff <= 8) continue;
          const inside =
            x >= overlayBox.left &&
            x < overlayBox.left + overlayBox.width &&
            y >= overlayBox.top &&
            y < overlayBox.top + overlayBox.height;
          if (inside) changedInsideCount++;
          else changedOutsideCount++;
        }
      }
      const outsidePixelCount = width * height - overlayBox.width * overlayBox.height;
      // 反転した範囲（30x30=900画素）はほぼ全部変わる。範囲外（約9100画素）は
      // WebP の境界ノイズがあっても数%を大きく下回るはず（画像全体には広がらない）
      expect(changedInsideCount).toBeGreaterThan(800);
      expect(changedOutsideCount).toBeLessThan(outsidePixelCount * 0.05);
    } finally {
      await fs.rm(path.dirname(hiddenAbsPath), { recursive: true, force: true });
    }
  });
});

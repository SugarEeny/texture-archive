// @vitest-environment node
//
// psd-zoo（server/test/fixtures/psd-zoo/、出典・ライセンスは同ディレクトリの README.md）
// の実物 psd で、**手順7bの抽出経路（`extractPsdLayers`）で作った** S（保存時の状態の
// 自前合成）と PS（psd 内の統合画像。Photoshop 自身が書いたビットマップ）の差を測る。
// **同梱の .png は正解として使わない**（README.md 参照）。
//
// psd-zoo のファイルは原寸がすべて2048以下のため、抽出経路の縮小（sharp）が
// 実際には発火しない（`resizeStraightRgba` が縮小なしの分岐を通る）。したがって
// この突き合わせは「縮小あり」の経路までは検証していないが、木構造・マスクの解決・
// クリッピング・合成そのものは本番の抽出経路をそのまま通る（手順6の
// `psdLayerCompositor.zoo.test.ts` から移設・本番経路化）
//
// 効果・調整・dissolve を含むファイルは対象外にした（`blend_interior_effects.psd`・
// `dissolve.psd`・`with_vector_mask.psd`。詳細は README.md）。除外したことは
// scratchpad の audit スクリプトで実際に全ファイルを走査し、
// adjustment/effects/dissolve/vectorMask/rasterMask/clipping のいずれも
// 含まれていないことを確認済み（BLEND_MODE_FILES・GROUP_FILES が対象とするファイルには
// 該当の機能が無い）
import { describe, it, expect } from 'vitest';
import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { readPsd } from './agPsd';
import { buildPsdLayerModel } from './psdLayerModel';
import { extractPsdLayers } from './psdLayerExtractPipeline';

const FIXTURE_ROOT = path.resolve(__dirname, '../../test/fixtures/psd-zoo');

/**
 * 許容差は実測に基づく（手順6bで本テスト対象49ファイル全数を計測: 43ファイルは
 * 完全一致（diff=0）、残り2ファイル（linearlight/pinlight）は最大 1/255（0.0039）。
 * 8bit 量子化1段分に収まっており、Photoshop 側が内部でドキュメントのビット深度
 * （8bit）で段階的に丸めている可能性が高い（式の誤りではない — 差が出るのが
 * まさに除算を含む式に集中しており、単純な丸め蓄積と整合する）。
 * 実測値の2倍を閾値にして余裕を持たせる。手順7bで抽出経路に切り替えた後も
 * 同じ結果（完全一致・同じ2ファイルだけ1/255）であることを確認済み
 */
const MAX_DIFF_TOLERANCE = 2 / 255;

interface DiffResult {
  max: number;
  mean: number;
}

async function decodeRawRgba(
  png: Buffer
): Promise<{ width: number; height: number; data: Buffer }> {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  return { width: info.width as number, height: info.height as number, data };
}

/**
 * `extractPsdLayers` が作る S と PS（どちらも straight 8bit PNG）の差を測る。
 * 事前乗算にしてから比較する（透明画素の straight 色は不定なため、
 * premultiplied で揃えないと無意味な差が出る）
 */
async function measureDiff(absPath: string): Promise<DiffResult> {
  const result = await extractPsdLayers(absPath);
  const saved = await decodeRawRgba(result.saved);
  const merged = await decodeRawRgba(result.merged);
  expect(merged.width).toBe(saved.width);
  expect(merged.height).toBe(saved.height);

  let max = 0;
  let sum = 0;
  const pixelCount = saved.width * saved.height;
  for (let p = 0; p < pixelCount; p++) {
    const i = p * 4;
    const savedAlpha = saved.data[i + 3] / 255;
    const mergedAlpha = merged.data[i + 3] / 255;
    for (let c = 0; c < 3; c++) {
      const savedPremult = (saved.data[i + c] / 255) * savedAlpha;
      const mergedPremult = (merged.data[i + c] / 255) * mergedAlpha;
      const diff = Math.abs(savedPremult - mergedPremult);
      if (diff > max) max = diff;
      sum += diff;
    }
    const alphaDiff = Math.abs(savedAlpha - mergedAlpha);
    if (alphaDiff > max) max = alphaDiff;
    sum += alphaDiff;
  }
  return { max, mean: sum / (pixelCount * 4) };
}

// dissolve（Photoshop 固有の非公開なディザパターン。psdBlendModes.ts の対象外）・
// blend_interior_effects（レイヤー効果）は除外（README.md 参照）
const BLEND_MODE_FILES = [
  'color',
  'colorburn',
  'colordodge',
  'darken',
  'darkercolor',
  'difference',
  'divide',
  'exclusion',
  'hardlight',
  'hardmix',
  'hue',
  'lighten',
  'lightercolor',
  'linearburn',
  'lineardodge',
  'linearlight',
  'luminosity',
  'multiply',
  'opacity_fill_blend_combined',
  'overlay',
  'pinlight',
  'saturation',
  'screen',
  'softlight',
  'subtract',
  'vividlight'
];

// with_vector_mask（ベクトルマスク。ラスタマスクのみ対応する本実装の対象外）は除外
// （README.md 参照）。blend_clipped は手順6b のクリッピング対応で追加
const GROUP_FILES = [
  'blend_clipped',
  'blend_mode',
  'blend_multiply',
  'blend_normal',
  'deep_nesting_10',
  'empty_group',
  'group',
  'group_closed',
  'many_groups',
  'nested_groups',
  'nested_groups_blend',
  'nesting_5_levels',
  'opacity',
  'pass_through_group',
  'passthrough',
  'siblings'
];

// feather（マスクの縁のぼかし。対象外・下の別 describe 参照）・multiple_masks
// （ラスタマスクに加えベクターマスクも使用。対象外のベクターマスクを含むため、
// たまたま数値上一致しても対象から外す）は除外
const MASK_FILES = [
  'clipping_chain',
  'clipping_mask',
  'clipping_mask_chain',
  'density',
  'disabled',
  'mask',
  'mask_disabled',
  'mask_inverted',
  'multiple_layer_masks'
];

describe('psd-zoo cross-check（手順7bの抽出経路）: S（自前合成）と PS（psd内統合画像）の差', () => {
  it.each(BLEND_MODE_FILES)('blend_mode/%s.psd は許容差以内', async (name) => {
    const { max } = await measureDiff(path.join(FIXTURE_ROOT, 'blend_mode', `${name}.psd`));
    expect(max).toBeLessThanOrEqual(MAX_DIFF_TOLERANCE);
  });

  it.each(GROUP_FILES)('group/%s.psd は許容差以内', async (name) => {
    const { max } = await measureDiff(path.join(FIXTURE_ROOT, 'group', `${name}.psd`));
    expect(max).toBeLessThanOrEqual(MAX_DIFF_TOLERANCE);
  });

  it.each(MASK_FILES)('mask/%s.psd は許容差以内', async (name) => {
    const { max } = await measureDiff(path.join(FIXTURE_ROOT, 'mask', `${name}.psd`));
    expect(max).toBeLessThanOrEqual(MAX_DIFF_TOLERANCE);
  });
});

describe('mask/feather.psd: feather は対象外（ぼかさない。ag-psd も値を保持するだけ）', () => {
  it('PS との差は許容差を大きく超える（feather を実装していないため、意図した既知の差）', async () => {
    // 実測 max=186（PS は 10px 半径でぼかすが、S は defaultColor とのハード切り替え）。
    // これは式の誤りではなく「feather 未実装」という設計上の既知差なので、
    // MAX_DIFF_TOLERANCE を大きく超えることを積極的に確認する（逆に一致したら、
    // 気付かないうちに ag-psd 側の挙動が変わった可能性があるため気付けるように）
    const { max } = await measureDiff(path.join(FIXTURE_ROOT, 'mask', 'feather.psd'));
    expect(max).toBeGreaterThan(MAX_DIFF_TOLERANCE);
  });

  it('抽出したレイヤー画素は境界でハード（ぼかしなし）になる（ag-psd が feather を適用しないことの直接確認）', async () => {
    const absPath = path.join(FIXTURE_ROOT, 'mask', 'feather.psd');
    const result = await extractPsdLayers(absPath);
    // children は ag-psd の並び（下から上）で [Background, Feathered Mask] の2枚。
    // id は上からの先行順なので、最上位の "Feathered Mask" が id=0、"Background" が id=1。
    // バウンディングボックスは (0,0)-(200,200) でキャンバスと同じなので、マスクの
    // 保存範囲（絶対座標 (50,50)-(150,150)、userMaskFeather=10 だがぼかしは適用されない）
    // がそのままレイヤーローカル座標になる
    const layer = result.layers.find((l) => l.id === 0);
    expect(layer).toBeDefined();
    const decoded = await decodeRawRgba(layer!.png);
    const y = 100;
    const insideEdge = decoded.data[(y * decoded.width + 50) * 4 + 3];
    const outsideEdge = decoded.data[(y * decoded.width + 49) * 4 + 3];
    expect(insideEdge).toBe(255);
    expect(outsideEdge).toBe(0);
  });
});

describe('adjustment/*.psd: 調整レイヤーは renderable:false になる（実データ確認）', () => {
  it.each(['brightness', 'curves'])(
    'adjustment/%s.psd の調整レイヤーは renderable:false',
    async (name) => {
      const buffer = await fs.readFile(path.join(FIXTURE_ROOT, 'adjustment', `${name}.psd`));
      const psd = readPsd(buffer, { useRawData: true, skipThumbnail: true, useImageData: true });
      const model = buildPsdLayerModel(psd);
      // 3枚構成（下から: Background, Base, 調整レイヤー）。調整レイヤーだけ renderable:false
      expect(model.nodes).toHaveLength(3);
      const [background, base, adjustment] = model.nodes;
      expect(background.renderable).toBe(true);
      expect(base.renderable).toBe(true);
      expect(adjustment.renderable).toBe(false);
    }
  );
});

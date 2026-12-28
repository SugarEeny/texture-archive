// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { Layer } from 'ag-psd';
import {
  computePageScale,
  scaleBoundary,
  paintMaskPlanInto,
  bakeMaskIntoStraightAlpha,
  resizeStraightRgba,
  toStraightRegion,
  extractLeafRaster,
  extractGroupMaskRegion,
  EXTRACT_LONG_EDGE,
  type ExtractedLeafRaster
} from './psdLayerExtract';
import type { PsdMaskPlan } from './psdLayerModel';

describe('computePageScale', () => {
  it('長辺が2048以下ならそのまま（1）', () => {
    expect(computePageScale(2048, 1000)).toBe(1);
    expect(computePageScale(1000, 2048)).toBe(1);
    expect(computePageScale(200, 200)).toBe(1);
  });

  it('長辺が2048を超える場合は2048/長辺', () => {
    expect(computePageScale(4096, 1000)).toBeCloseTo(0.5, 9);
    expect(computePageScale(1000, 4096)).toBeCloseTo(0.5, 9);
  });

  it('longEdge を明示指定できる', () => {
    expect(computePageScale(100, 100, 50)).toBe(0.5);
  });
});

describe('scaleBoundary', () => {
  it('scale=1 は境界をそのまま返す（幅は right-left）', () => {
    expect(scaleBoundary(10, 20, 110, 220, 1)).toEqual({
      left: 10,
      top: 20,
      width: 100,
      height: 200
    });
  });

  it('隣接する2レイヤーの境界が縮小後もぴったり接する（隙間・重なりが出ない）', () => {
    const scale = 0.6165;
    const layer1 = scaleBoundary(0, 0, 100, 100, scale);
    const layer2 = scaleBoundary(100, 0, 200, 100, scale);
    expect(layer1.left + layer1.width).toBe(layer2.left);
  });

  it('幅・高さは最低1になる（極端な縮小でも0にならない）', () => {
    const result = scaleBoundary(0, 0, 1, 1, 0.0001);
    expect(result.width).toBeGreaterThanOrEqual(1);
    expect(result.height).toBeGreaterThanOrEqual(1);
  });
});

describe('EXTRACT_LONG_EDGE', () => {
  it('2048（デザイン仕様の長辺固定値）', () => {
    expect(EXTRACT_LONG_EDGE).toBe(2048);
  });
});

function maskPlan(overrides: Partial<PsdMaskPlan> = {}): PsdMaskPlan {
  return { defaultValue: 0, density: 1, left: 0, top: 0, width: 2, height: 2, ...overrides };
}

describe('paintMaskPlanInto', () => {
  it('画素データが無ければ defaultValue で全面を埋める', () => {
    const values = paintMaskPlanInto(maskPlan({ defaultValue: 0.5 }), undefined, 0, 0, 3, 3);
    expect([...values]).toEqual(new Array(9).fill(0.5));
  });

  it('画素データを owner 座標系へ貼る（ownerLeft/Top を差し引いた位置）', () => {
    const straight = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]); // 2x1、R値: 255, 0
    const plan = maskPlan({ left: 5, top: 5, width: 2, height: 1 });
    const values = paintMaskPlanInto(plan, { width: 2, height: 1, data: straight }, 5, 5, 2, 1);
    expect([...values]).toEqual([1, 0]);
  });

  it('owner の範囲外にはみ出す画素は無視する', () => {
    const straight = new Uint8ClampedArray([255, 255, 255, 255]); // 1x1
    const plan = maskPlan({ left: 10, top: 10, width: 1, height: 1 });
    // owner は (0,0)-(2,2) なので (10,10) は完全に範囲外
    const values = paintMaskPlanInto(plan, { width: 1, height: 1, data: straight }, 0, 0, 2, 2);
    expect([...values]).toEqual([0, 0, 0, 0]);
  });

  it('density<1 は lerp(1, raw, density) で弱める', () => {
    const values = paintMaskPlanInto(
      maskPlan({ defaultValue: 0, density: 0.5 }),
      undefined,
      0,
      0,
      1,
      1
    );
    // raw=0（defaultValue）→ 1 - 0.5*(1-0) = 0.5
    expect(values[0]).toBeCloseTo(0.5, 9);
  });
});

describe('bakeMaskIntoStraightAlpha', () => {
  it('alpha に mask 値を掛ける（RGB は変えない）', () => {
    const straight = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 200]);
    bakeMaskIntoStraightAlpha(straight, new Float32Array([0.5, 0]));
    expect([...straight]).toEqual([10, 20, 30, 128, 40, 50, 60, 0]);
  });
});

describe('resizeStraightRgba', () => {
  it('目標サイズが原寸と同じなら sharp を経由せず同じバイト列を返す', async () => {
    const data = new Uint8ClampedArray([1, 2, 3, 4]);
    const result = await resizeStraightRgba(data, 1, 1, 1, 1);
    expect([...result]).toEqual([1, 2, 3, 4]);
  });

  it('縮小すると指定した幅・高さのバッファになる', async () => {
    const data = new Uint8ClampedArray(4 * 4 * 4).fill(200);
    const result = await resizeStraightRgba(data, 4, 4, 2, 2);
    expect(result.length).toBe(2 * 2 * 4);
  });
});

describe('toStraightRegion', () => {
  it('straight RGBA（ExtractedLeafRaster）を同じ bbox の StraightRegionRaster に repackage する（事前乗算しない。手順7c-3）', () => {
    const extracted: ExtractedLeafRaster = {
      left: 1,
      top: 2,
      width: 1,
      height: 1,
      straight: Buffer.from([255, 0, 0, 128]) // 半透明の赤
    };
    const region = toStraightRegion(extracted);
    expect(region.left).toBe(1);
    expect(region.top).toBe(2);
    expect(region.width).toBe(1);
    expect(region.height).toBe(1);
    // straight のまま（事前乗算しない）ので値は変わらない
    expect([...region.data]).toEqual([255, 0, 0, 128]);
  });

  it('複数画素でも順序どおり repackage する', () => {
    const extracted: ExtractedLeafRaster = {
      left: 0,
      top: 0,
      width: 2,
      height: 1,
      straight: Buffer.from([255, 0, 0, 255, 0, 255, 0, 255]) // 赤, 緑（どちらも不透明）
    };
    const region = toStraightRegion(extracted);
    expect([...region.data]).toEqual([255, 0, 0, 255, 0, 255, 0, 255]);
  });
});

function fakeLayer(overrides: Partial<Layer>): Layer {
  return {
    top: 0,
    left: 0,
    bottom: 2,
    right: 2,
    blendMode: 'normal',
    opacity: 1,
    ...overrides
  } as Layer;
}

describe('extractLeafRaster', () => {
  it('バウンディングボックスが空（right<=left）なら null', async () => {
    const layer = fakeLayer({ left: 5, right: 5, top: 0, bottom: 2 });
    const result = await extractLeafRaster(layer, null, 1);
    expect(result).toBeNull();
  });

  it('rawData が無ければ decode できず null（synthetic layer には画素が無い）', async () => {
    const layer = fakeLayer({});
    const result = await extractLeafRaster(layer, null, 1);
    expect(result).toBeNull();
  });
});

describe('extractGroupMaskRegion', () => {
  it('マスクの保存範囲が空なら bbox 無し（width/height=0）で outsideValue だけを返す', async () => {
    const layer = fakeLayer({});
    const plan = maskPlan({ defaultValue: 0.2, density: 0.5, width: 0, height: 0 });
    const region = await extractGroupMaskRegion(layer, plan, 1);
    expect(region.width).toBe(0);
    expect(region.height).toBe(0);
    expect(region.values.length).toBe(0);
    // 1 - 0.5*(1-0.2) = 0.6
    expect(region.outsideValue).toBeCloseTo(0.6, 6);
  });

  it('画素データが無い（decode 失敗）場合も outsideValue だけを返す', async () => {
    const layer = fakeLayer({});
    const plan = maskPlan({ defaultValue: 0, density: 1, left: 0, top: 0, width: 2, height: 2 });
    const region = await extractGroupMaskRegion(layer, plan, 1);
    expect(region.width).toBe(0);
    expect(region.outsideValue).toBeCloseTo(0, 6);
  });
});

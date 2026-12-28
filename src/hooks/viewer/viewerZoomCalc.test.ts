import { describe, it, expect } from 'vitest';
import {
  computeFitScale,
  computeContentSize,
  resolveScaleBounds,
  resolveSlideScale
} from './viewerZoomCalc';
import type { PageGroup } from './pageGrouping';

const sizes = new Map([
  [1, { width: 600, height: 900 }],
  [2, { width: 400, height: 800 }],
  [3, { width: 1200, height: 800 }]
]);

describe('computeFitScale', () => {
  it('幅と高さのどちらか小さい方の倍率を返す（幅制限）', () => {
    // container 800x600, content 400x600 → heightFit=1.0, widthFit=2.0 → min=1.0
    expect(computeFitScale(800, 600, 400, 600)).toBeCloseTo(1.0);
  });

  it('幅と高さのどちらか小さい方の倍率を返す（高さ制限）', () => {
    // container 800x600, content 1600x600 → widthFit=0.5, heightFit=1.0 → min=0.5
    expect(computeFitScale(800, 600, 1600, 600)).toBeCloseTo(0.5);
  });

  it('コンテナより小さい画像は既定では拡大せず1で頭打ちにする', () => {
    // container 800x600, content 200x150 → widthFit=4, heightFit=4 だが upscale 無しなので 1
    expect(computeFitScale(800, 600, 200, 150)).toBeCloseTo(1.0);
  });

  it('upscale を許可するとコンテナより小さい画像も拡大される', () => {
    // container 800x600, content 200x150 → widthFit=4, heightFit=4 → 4
    expect(computeFitScale(800, 600, 200, 150, true)).toBeCloseTo(4.0);
  });

  it('upscale を許可してもコンテナより大きい画像の倍率は変わらない', () => {
    expect(computeFitScale(800, 600, 1600, 600, true)).toBeCloseTo(0.5);
  });

  it('コンテナサイズが0のときは1を返す', () => {
    expect(computeFitScale(0, 600, 400, 600)).toBe(1);
    expect(computeFitScale(800, 0, 400, 600)).toBe(1);
  });

  it('コンテンツサイズが0のときは1を返す', () => {
    expect(computeFitScale(800, 600, 0, 600)).toBe(1);
    expect(computeFitScale(800, 600, 400, 0)).toBe(1);
  });
});

describe('resolveScaleBounds', () => {
  it('通常の画像（fitScale が 1 未満）では絶対値の下限0.1・上限8をそのまま使う', () => {
    expect(resolveScaleBounds(0.5)).toEqual({ min: 0.1, max: 8 });
  });

  it('コンテナに対して巨大な画像では下限を fitScale まで下げる', () => {
    // fitScale=0.05 なのに下限が 0.1 だと、custom から fit へ降りられなくなる
    expect(resolveScaleBounds(0.05)).toEqual({ min: 0.05, max: 8 });
  });

  it('引き伸ばしで fitScale が 1 を超えるときは上限を fitScale の4倍まで広げる', () => {
    expect(resolveScaleBounds(3)).toEqual({ min: 0.1, max: 12 });
  });

  it('fitScale が上限に近くても、拡大の余地が必ず残る', () => {
    // fitScale=9 で上限が 8 のままだと拡大・縮小ボタンが両方 disabled になる
    expect(resolveScaleBounds(9)).toEqual({ min: 0.1, max: 36 });
  });
});

describe('resolveSlideScale', () => {
  const base = {
    naturalSizes: sizes,
    imageGap: 0,
    containerW: 600,
    containerH: 800,
    modeScale: 0.5,
    fitUpscale: false
  };

  it('fit: 渡されたグループ自身の収まり倍率を計算する（前後スロットが別倍率で描かれないように）', () => {
    // page 1 は 600x900 → widthFit=1, heightFit=800/900≈0.889 → 0.889
    const scale = resolveSlideScale({
      ...base,
      zoomMode: 'fit',
      group: { kind: 'single', page: 1 }
    });
    expect(scale).toBeCloseTo(800 / 900);
  });

  it('fit: 同じ呼び出しでもグループが違えば別の倍率になる', () => {
    // page 3 は 1200x800 → widthFit=0.5, heightFit=1 → 0.5
    const scale = resolveSlideScale({
      ...base,
      zoomMode: 'fit',
      group: { kind: 'single', page: 3 }
    });
    expect(scale).toBeCloseTo(0.5);
  });

  it('fit: 引き伸ばしを許すと 1 を超える', () => {
    // container 1200x1800, page 2 は 400x800 → widthFit=3, heightFit=2.25 → 2.25
    const scale = resolveSlideScale({
      ...base,
      containerW: 1200,
      containerH: 1800,
      zoomMode: 'fit',
      group: { kind: 'single', page: 2 },
      fitUpscale: true
    });
    expect(scale).toBeCloseTo(2.25);
  });

  it('fit-width: 幅を基準にグループごとの倍率を計算する（高さは見ない）', () => {
    // page 3 は 1200x800、containerW=600 → 0.5（高さ基準の 1.0 には引きずられない）
    expect(
      resolveSlideScale({ ...base, zoomMode: 'fit-width', group: { kind: 'single', page: 3 } })
    ).toBeCloseTo(0.5);
    // page 2 は 400x800 → 600/400 = 1.5（画面幅モードは明示指定なので引き伸ばす）
    expect(
      resolveSlideScale({ ...base, zoomMode: 'fit-width', group: { kind: 'single', page: 2 } })
    ).toBeCloseTo(1.5);
  });

  it('fit 系以外は modeScale をそのまま使う', () => {
    expect(
      resolveSlideScale({ ...base, zoomMode: 'custom', group: { kind: 'single', page: 3 } })
    ).toBe(0.5);
    expect(
      resolveSlideScale({ ...base, zoomMode: 'dot', group: { kind: 'single', page: 3 } })
    ).toBe(0.5);
  });

  it('グループが無い / 原寸が未取得なら modeScale にフォールバックする', () => {
    expect(resolveSlideScale({ ...base, zoomMode: 'fit', group: null })).toBe(0.5);
    expect(
      resolveSlideScale({ ...base, zoomMode: 'fit', group: { kind: 'single', page: 99 } })
    ).toBe(0.5);
  });
});

describe('computeContentSize', () => {
  describe('single グループ', () => {
    it('naturalSizes に存在するページのサイズを返す', () => {
      const group: PageGroup = { kind: 'single', page: 1 };
      expect(computeContentSize(group, sizes, 0)).toEqual({ width: 600, height: 900 });
    });

    it('naturalSizes に存在しないページは null を返す', () => {
      const group: PageGroup = { kind: 'single', page: 99 };
      expect(computeContentSize(group, sizes, 0)).toBeNull();
    });
  });

  describe('pair グループ', () => {
    it('2画像の合計幅 + gap, 最大高さを返す', () => {
      // right=1(600x900), left=2(400x800), gap=4
      const group: PageGroup = { kind: 'pair', right: 1, left: 2 };
      expect(computeContentSize(group, sizes, 4)).toEqual({ width: 1004, height: 900 });
    });

    it('gap=0 のとき画像幅の合計のみ', () => {
      const group: PageGroup = { kind: 'pair', right: 1, left: 2 };
      expect(computeContentSize(group, sizes, 0)).toEqual({ width: 1000, height: 900 });
    });

    it('片方が存在しないとき null を返す', () => {
      const group: PageGroup = { kind: 'pair', right: 1, left: 99 };
      expect(computeContentSize(group, sizes, 0)).toBeNull();
    });
  });
});

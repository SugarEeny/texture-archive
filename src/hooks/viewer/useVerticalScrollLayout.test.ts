import { describe, it, expect } from 'vitest';
import {
  computePageHeight,
  buildCumulativeOffsets,
  pageAtScrollTop,
  resolveVerticalModeScale,
  computeScrollFraction,
  computeTrailingSpacer,
  resolveRelativeTarget,
  computeVerticalEffectiveScale
} from './useVerticalScrollLayout';

const sizes = new Map([
  [1, { width: 800, height: 1200 }],
  [2, { width: 600, height: 900 }],
  [3, { width: 400, height: 800 }],
  [4, { width: 1600, height: 400 }], // 横長画像
  [5, { width: 200, height: 150 }] // コンテナより小さい画像
]);

const containerW = 400;
const containerH = 600;

describe('computePageHeight', () => {
  it('fit モード・縦長画像: containerH を返す', () => {
    // page1: 800x1200 (縦長) → 高さ基準 fit → containerH
    expect(computePageHeight(1, 'fit', containerW, containerH, sizes, 1)).toBe(containerH);
  });

  it('fit モード・横長画像: min(containerH, containerW * natH/natW) を返す', () => {
    // page4: 1600x400 (横長) → 横幅基準 fit → containerW(400) * 400/1600 = 100
    expect(computePageHeight(4, 'fit', containerW, containerH, sizes, 1)).toBe(100);
  });

  it('fit モード・コンテナより小さい画像: 原寸高を上限にする', () => {
    // page5: 200x150 → widthFit=2, heightFit=4 だが引き伸ばさないので原寸高のまま
    expect(computePageHeight(5, 'fit', containerW, containerH, sizes, 1)).toBe(150);
  });

  it('fit モード・引き伸ばしを許すとコンテナに合わせて拡大する', () => {
    // page5: 200x150 → min(400/200, 600/150)=2 → 150*2=300
    expect(computePageHeight(5, 'fit', containerW, containerH, sizes, 1, true)).toBe(300);
  });

  it('fit モード・サイズ未取得: containerH にフォールバック', () => {
    expect(computePageHeight(99, 'fit', containerW, containerH, sizes, 1)).toBe(containerH);
  });

  it('fit-width モード: containerW * (natH / natW) * modeScale', () => {
    // page1: 800x1200 → 400 * (1200/800) * 1 = 600
    expect(computePageHeight(1, 'fit-width', containerW, containerH, sizes, 1)).toBe(600);
    // modeScale=2 → 1200
    expect(computePageHeight(1, 'fit-width', containerW, containerH, sizes, 2)).toBe(1200);
    // page3: 400x800 → 400 * (800/400) * 1 = 800
    expect(computePageHeight(3, 'fit-width', containerW, containerH, sizes, 1)).toBe(800);
  });

  it('dot モード: natH * modeScale', () => {
    expect(computePageHeight(1, 'dot', containerW, containerH, sizes, 1)).toBe(1200);
    expect(computePageHeight(1, 'dot', containerW, containerH, sizes, 2)).toBe(2400);
  });

  it('custom モード: natH * modeScale', () => {
    expect(computePageHeight(1, 'custom', containerW, containerH, sizes, 1.5)).toBe(1800);
  });

  it('サイズ不明のページは containerH にフォールバック', () => {
    expect(computePageHeight(99, 'fit-width', containerW, containerH, sizes, 1)).toBe(containerH);
    expect(computePageHeight(99, 'dot', containerW, containerH, sizes, 2)).toBe(containerH);
  });
});

describe('buildCumulativeOffsets', () => {
  it('3ページ、gap=0 の累積オフセット', () => {
    const heights = [600, 600, 800];
    const offsets = buildCumulativeOffsets(heights, 0);
    // page1=0, page2=600, page3=1200
    expect(offsets).toEqual([0, 600, 1200]);
  });

  it('gap=10 のとき間隔が加算される', () => {
    const heights = [600, 600, 800];
    const offsets = buildCumulativeOffsets(heights, 10);
    // page1=0, page2=610, page3=1220
    expect(offsets).toEqual([0, 610, 1220]);
  });

  it('1ページのとき offset は [0]', () => {
    expect(buildCumulativeOffsets([600], 0)).toEqual([0]);
  });
});

describe('resolveVerticalModeScale', () => {
  it('dot: modeScale をそのまま返す（DPR 補正済みスケールを維持）', () => {
    expect(resolveVerticalModeScale('dot', 0.5)).toBe(0.5);
  });

  it('dot + dpr=1 相当 (modeScale=1): 1 を返す', () => {
    expect(resolveVerticalModeScale('dot', 1)).toBe(1);
  });

  it('fit: コンテナ依存のため 1 を返す', () => {
    expect(resolveVerticalModeScale('fit', 0.75)).toBe(1);
  });

  it('fit-width: コンテナ依存のため 1 を返す', () => {
    expect(resolveVerticalModeScale('fit-width', 1.5)).toBe(1);
  });
});

describe('computeScrollFraction', () => {
  // offsets: [0, 600, 1200] → 3ページ各600px, gap=0
  const offs = [0, 600, 1200];

  it('scrollTop=0 → 1.0（page1 先頭）', () => {
    expect(computeScrollFraction(0, offs, 3)).toBeCloseTo(1.0);
  });

  it('scrollTop=300 → 1.5（page1 中間）', () => {
    expect(computeScrollFraction(300, offs, 3)).toBeCloseTo(1.5);
  });

  it('scrollTop=600 → 2.0（page2 先頭）', () => {
    expect(computeScrollFraction(600, offs, 3)).toBeCloseTo(2.0);
  });

  it('scrollTop=1200 → 3.0（最終ページ先頭 = totalPages 上限）', () => {
    expect(computeScrollFraction(1200, offs, 3)).toBeCloseTo(3.0);
  });

  it('offsets が空のとき 1 を返す', () => {
    expect(computeScrollFraction(100, [], 3)).toBe(1);
  });

  it('totalPages=0 のとき 1 を返す', () => {
    expect(computeScrollFraction(100, offs, 0)).toBe(1);
  });
});

describe('computeTrailingSpacer', () => {
  it('空配列 → 0', () => {
    expect(computeTrailingSpacer([], 600)).toBe(0);
  });

  it('最終ページがビューポートより高い（縦長画像）→ 0', () => {
    // heights=[600,600,800], containerH=600: 最終800 > 600 → スペーサー不要
    expect(computeTrailingSpacer([600, 600, 800], 600)).toBe(0);
  });

  it('最終ページがビューポートより低い（横長画像）→ containerH - last', () => {
    // heights=[600,600,100], containerH=600: 最終100 < 600 → 500
    expect(computeTrailingSpacer([600, 600, 100], 600)).toBe(500);
  });

  it('containerH=0 → 0', () => {
    expect(computeTrailingSpacer([600, 100], 0)).toBe(0);
  });
});

describe('resolveRelativeTarget', () => {
  // offsets: [0, 405, 810, 1215, 1620] (5ページ, 各405px)
  const offs = [0, 405, 810, 1215, 1620];
  const total = 5;

  it('中間: scrollTop がページ3先頭 → delta=+1 → ページ4', () => {
    expect(resolveRelativeTarget(810, offs, 1, total)).toBe(4);
  });

  it('中間: delta=-1 → ページ2', () => {
    expect(resolveRelativeTarget(810, offs, -1, total)).toBe(2);
  });

  it('先頭(ページ1): delta=-1 → クランプで1のまま', () => {
    expect(resolveRelativeTarget(0, offs, -1, total)).toBe(1);
  });

  it('末尾(ページ5): delta=+1 → クランプで5のまま', () => {
    expect(resolveRelativeTarget(1620, offs, 1, total)).toBe(5);
  });

  it('scrollTop がページ境界中間でも live 位置基準でページ計算', () => {
    // scrollTop=200 → pageAtScrollTop=0 (ページ1) → delta=+1 → ページ2
    expect(resolveRelativeTarget(200, offs, 1, total)).toBe(2);
  });
});

describe('computeVerticalEffectiveScale', () => {
  // sizes: page1=800x1200(縦長), page4=1600x400(横長)
  // containerW=400, containerH=600

  it('fit・縦長ページ: min(containerH/natH, containerW/natW) を返す', () => {
    // page1(800x1200): min(600/1200, 400/800) = min(0.5, 0.5) = 0.5
    expect(computeVerticalEffectiveScale(1, 'fit', containerW, containerH, sizes, 1)).toBeCloseTo(
      0.5
    );
  });

  it('fit・横長ページ: containerW/natW が基準になる', () => {
    // page4(1600x400): min(600/400, 400/1600) = min(1.5, 0.25) = 0.25
    expect(computeVerticalEffectiveScale(4, 'fit', containerW, containerH, sizes, 1)).toBeCloseTo(
      0.25
    );
  });

  it('fit-width: containerW / natW を返す（modeScale は縦モードで 1 に解決済）', () => {
    // page1(800x1200): 400/800 = 0.5
    expect(
      computeVerticalEffectiveScale(1, 'fit-width', containerW, containerH, sizes, 1)
    ).toBeCloseTo(0.5);
    // page4(1600x400): 400/1600 = 0.25
    expect(
      computeVerticalEffectiveScale(4, 'fit-width', containerW, containerH, sizes, 1)
    ).toBeCloseTo(0.25);
  });

  it('dot: modeScale をそのまま返す（コンテナサイズ非依存）', () => {
    // dpr=2 → modeScale=0.5 → scale=0.5 → *dpr*100=100%
    expect(computeVerticalEffectiveScale(1, 'dot', containerW, containerH, sizes, 0.5)).toBeCloseTo(
      0.5
    );
  });

  it('dot・コンテナ未確定(0)でも modeScale を返す', () => {
    // dot はコンテナ非依存のため 0-size フレームでも正確値
    expect(computeVerticalEffectiveScale(1, 'dot', 0, 0, sizes, 0.5)).toBeCloseTo(0.5);
  });

  it('fit/fit-width・コンテナ未確定(0) → 1 にフォールバック（初期フレーム保護）', () => {
    expect(computeVerticalEffectiveScale(1, 'fit', 0, 0, sizes, 1)).toBe(1);
    expect(computeVerticalEffectiveScale(1, 'fit-width', 0, 0, sizes, 1)).toBe(1);
  });

  it('サイズ未取得ページ → 1 にフォールバック', () => {
    expect(computeVerticalEffectiveScale(99, 'fit', containerW, containerH, sizes, 1)).toBe(1);
    expect(computeVerticalEffectiveScale(99, 'fit-width', containerW, containerH, sizes, 1)).toBe(
      1
    );
    expect(computeVerticalEffectiveScale(99, 'dot', containerW, containerH, sizes, 0.5)).toBe(1);
  });
});

describe('pageAtScrollTop', () => {
  // offsets: [0, 600, 1200] (gap=0, 3 pages)
  const offsets = [0, 600, 1200];

  it('scrollTop=0 → page index 0 (1ページ目)', () => {
    expect(pageAtScrollTop(0, offsets)).toBe(0);
  });

  it('scrollTop=599 → page index 0', () => {
    expect(pageAtScrollTop(599, offsets)).toBe(0);
  });

  it('scrollTop=600 → page index 1', () => {
    expect(pageAtScrollTop(600, offsets)).toBe(1);
  });

  it('scrollTop=1199 → page index 1', () => {
    expect(pageAtScrollTop(1199, offsets)).toBe(1);
  });

  it('scrollTop=1200 → page index 2', () => {
    expect(pageAtScrollTop(1200, offsets)).toBe(2);
  });

  it('scrollTop が最大を超えても最後のページ index', () => {
    expect(pageAtScrollTop(9999, offsets)).toBe(2);
  });

  it('横長画像の小数オフセット: scrollTop=floor(offset) でも正しいページを返す', () => {
    // containerW=720, 画像 1900x1069: height = 720*(1069/1900) = 405.094...
    // ブラウザは scrollTo(405.094) を scrollTop=405 に切り捨てる
    // floor(405.094)=405 <= 405 → page index 1 (2ページ目)
    const fractional = [0, 405.094736842105, 810.18947368421];
    expect(pageAtScrollTop(405, fractional)).toBe(1);
    expect(pageAtScrollTop(810, fractional)).toBe(2);
  });
});

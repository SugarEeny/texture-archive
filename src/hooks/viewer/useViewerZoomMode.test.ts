import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useViewerZoomMode } from './useViewerZoomMode';
import type { PageGroup } from './pageGrouping';
import { MIN_SCALE, MAX_SCALE } from './viewerZoomConstants';

const sizes = new Map([
  [1, { width: 400, height: 600 }],
  [2, { width: 400, height: 600 }]
]);

const singleGroup: PageGroup = { kind: 'single', page: 1 };
const pairGroup: PageGroup = { kind: 'pair', right: 1, left: 2 };
const container = { w: 800, h: 600 };

describe('初期状態', () => {
  it('mode は fit', () => {
    const { result } = renderHook(() => useViewerZoomMode(container, singleGroup, sizes, 0));
    expect(result.current.mode).toBe('fit');
  });

  it('customScale は 1', () => {
    const { result } = renderHook(() => useViewerZoomMode(container, singleGroup, sizes, 0));
    expect(result.current.customScale).toBe(1);
  });
});

describe('modeScale 計算', () => {
  it('fit: container 800x600, 画像 400x600 → widthFit=2, heightFit=1 → min=1', () => {
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 800, h: 600 }, singleGroup, sizes, 0)
    );
    expect(result.current.modeScale).toBeCloseTo(1.0);
  });

  it('fit-width: container 800px, 画像 400px → 2.0', () => {
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 800, h: 600 }, singleGroup, sizes, 0)
    );
    act(() => result.current.setMode('fit-width'));
    expect(result.current.modeScale).toBeCloseTo(2.0);
  });

  it('dot: 常に 1', () => {
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 800, h: 600 }, singleGroup, sizes, 0)
    );
    act(() => result.current.setMode('dot'));
    expect(result.current.modeScale).toBe(1);
  });

  it('custom: customScale をそのまま返す', () => {
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 800, h: 600 }, singleGroup, sizes, 0)
    );
    act(() => {
      result.current.setMode('custom');
      result.current.setCustomScale(1.5);
    });
    expect(result.current.modeScale).toBeCloseTo(1.5);
  });

  it('見開き pair: 幅は 2画像合計 + gap で計算', () => {
    // container 400x1200, 2画像各 400x600, gap=100 → contentW=900, contentH=600
    // widthFit=400/900≈0.444, heightFit=1200/600=2.0 → min=400/900
    // （gap を無視すると 400/800=0.5 になるので、gap が効いていることが判別できる）
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 400, h: 1200 }, pairGroup, sizes, 100)
    );
    expect(result.current.modeScale).toBeCloseTo(400 / 900);
  });

  it('fit: コンテナより小さい画像は拡大せず 1 に留める（実描画と一致させる）', () => {
    // container 1600x900, 画像 400x600 → widthFit=4, heightFit=1.5 だが upscale 無しで 1
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 1600, h: 900 }, singleGroup, sizes, 0)
    );
    expect(result.current.fitScale).toBeCloseTo(1.0);
    expect(result.current.modeScale).toBeCloseTo(1.0);
  });

  it('fit: fitUpscale を渡すとコンテナに合わせて引き伸ばす', () => {
    // container 1600x900, 画像 400x600 → widthFit=4, heightFit=1.5 → 1.5
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 1600, h: 900 }, singleGroup, sizes, 0, 1, true)
    );
    expect(result.current.fitScale).toBeCloseTo(1.5);
  });

  it('group が null のとき fitScale=1, modeScale=1', () => {
    const { result } = renderHook(() => useViewerZoomMode({ w: 800, h: 600 }, null, sizes, 0));
    expect(result.current.fitScale).toBe(1);
    expect(result.current.modeScale).toBe(1);
  });
});

describe('fitScale', () => {
  it('fit と同じ値が返る', () => {
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 800, h: 600 }, singleGroup, sizes, 0)
    );
    act(() => result.current.setMode('fit-width'));
    // fitScale は mode に関わらず常に fit の計算値
    expect(result.current.fitScale).toBeCloseTo(1.0);
  });
});

describe('incrementCustom / decrementCustom', () => {
  it('incrementCustom: 1.25 倍に増加', () => {
    const { result } = renderHook(() => useViewerZoomMode(container, singleGroup, sizes, 0));
    act(() => result.current.incrementCustom());
    expect(result.current.customScale).toBeCloseTo(1.25);
  });

  it('decrementCustom: 1.25 で割って減少', () => {
    const { result } = renderHook(() => useViewerZoomMode(container, singleGroup, sizes, 0));
    act(() => result.current.decrementCustom());
    expect(result.current.customScale).toBeCloseTo(0.8);
  });

  it('倍率が大きいほど1回の変化幅も大きい（加算だと高倍率でほぼ動かない）', () => {
    const { result } = renderHook(() => useViewerZoomMode(container, singleGroup, sizes, 0));
    act(() => result.current.setCustomScale(4));
    act(() => result.current.incrementCustom());
    expect(result.current.customScale).toBeCloseTo(5);
  });

  it('MIN_SCALE 以下にはならない', () => {
    const { result } = renderHook(() => useViewerZoomMode(container, singleGroup, sizes, 0));
    act(() => result.current.setCustomScale(MIN_SCALE - 1));
    expect(result.current.customScale).toBe(MIN_SCALE);
  });

  it('MAX_SCALE 以上にはならない', () => {
    const { result } = renderHook(() => useViewerZoomMode(container, singleGroup, sizes, 0));
    act(() => result.current.setCustomScale(MAX_SCALE + 1));
    expect(result.current.customScale).toBe(MAX_SCALE);
  });
});

describe('dot モードの DPR 考慮', () => {
  it('dot + dpr=2 → modeScale=0.5 (物理ピクセル等倍)', () => {
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 800, h: 600 }, singleGroup, sizes, 0, 2)
    );
    act(() => result.current.setMode('dot'));
    expect(result.current.modeScale).toBeCloseTo(0.5);
  });

  it('dot + dpr=1 (デフォルト) → modeScale=1 (従来どおり)', () => {
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 800, h: 600 }, singleGroup, sizes, 0, 1)
    );
    act(() => result.current.setMode('dot'));
    expect(result.current.modeScale).toBe(1);
  });

  it('fit は dpr の影響を受けない', () => {
    // container 800x600, 画像 400x600 → fitScale=1.0 (dpr 無関係)
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 800, h: 600 }, singleGroup, sizes, 0, 2)
    );
    // fit モード（初期値）: dpr=2 でも fitScale=1.0 のまま
    expect(result.current.modeScale).toBeCloseTo(1.0);
  });

  it('dpr 引数省略時はデフォルト 1 として動作し既存の dot=1 を維持', () => {
    const { result } = renderHook(() =>
      useViewerZoomMode({ w: 800, h: 600 }, singleGroup, sizes, 0)
    );
    act(() => result.current.setMode('dot'));
    expect(result.current.modeScale).toBe(1);
  });
});

describe('containerOverflow', () => {
  it('fit モードで hidden', () => {
    const { result } = renderHook(() => useViewerZoomMode(container, singleGroup, sizes, 0));
    expect(result.current.containerOverflow).toBe('hidden');
  });

  it('fit-width モードで auto', () => {
    const { result } = renderHook(() => useViewerZoomMode(container, singleGroup, sizes, 0));
    act(() => result.current.setMode('fit-width'));
    expect(result.current.containerOverflow).toBe('auto');
  });

  it('dot モードで auto', () => {
    const { result } = renderHook(() => useViewerZoomMode(container, singleGroup, sizes, 0));
    act(() => result.current.setMode('dot'));
    expect(result.current.containerOverflow).toBe('auto');
  });
});

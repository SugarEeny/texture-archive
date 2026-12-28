import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useViewerZoomCoordinator } from './useViewerZoomCoordinator';
import type { ViewerZoomMode } from '../../types/viewer';

function makeZoomMode(
  overrides: Partial<{
    mode: ViewerZoomMode;
    modeScale: number;
    fitScale: number;
    customScale: number;
  }> = {}
) {
  const state = {
    mode: (overrides.mode ?? 'fit') as ViewerZoomMode,
    modeScale: overrides.modeScale ?? 1,
    fitScale: overrides.fitScale ?? 1,
    customScale: overrides.customScale ?? 1
  };
  const setMode = vi.fn((m: ViewerZoomMode) => {
    state.mode = m;
  });
  const setCustomScale = vi.fn((s: number) => {
    state.customScale = s;
  });
  const incrementCustom = vi.fn(() => {
    state.customScale += 0.1;
  });
  const decrementCustom = vi.fn(() => {
    state.customScale -= 0.1;
  });

  return {
    get mode() {
      return state.mode;
    },
    get modeScale() {
      return state.modeScale;
    },
    get fitScale() {
      return state.fitScale;
    },
    get customScale() {
      return state.customScale;
    },
    setMode,
    setCustomScale,
    incrementCustom,
    decrementCustom,
    containerOverflow: 'hidden' as const
  };
}

describe('wrappedZoomIn', () => {
  it('fit モードからの zoomIn: custom に切替 + modeScale×STEP でセット', () => {
    const zm = makeZoomMode({ mode: 'fit', modeScale: 0.8 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.wrappedZoomIn());
    expect(zm.setMode).toHaveBeenCalledWith('custom');
    expect(zm.setCustomScale).toHaveBeenCalledWith(expect.closeTo(1, 5));
  });

  it('fit-width モードからの zoomIn: custom に切替', () => {
    const zm = makeZoomMode({ mode: 'fit-width', modeScale: 2 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.wrappedZoomIn());
    expect(zm.setMode).toHaveBeenCalledWith('custom');
    expect(zm.setCustomScale).toHaveBeenCalledWith(expect.closeTo(2.5, 5));
  });

  it('custom モードからの zoomIn: incrementCustom を呼ぶ', () => {
    const zm = makeZoomMode({ mode: 'custom', customScale: 1.5 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.wrappedZoomIn());
    expect(zm.incrementCustom).toHaveBeenCalled();
    expect(zm.setMode).not.toHaveBeenCalled();
  });
});

describe('wrappedZoomOut', () => {
  it('fit モードからの zoomOut: modeScale > fitScale なら custom に切替', () => {
    const zm = makeZoomMode({ mode: 'fit', modeScale: 2.0, fitScale: 1.0 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.wrappedZoomOut());
    expect(zm.setMode).toHaveBeenCalledWith('custom');
    expect(zm.setCustomScale).toHaveBeenCalledWith(expect.closeTo(1.6, 5));
  });

  it('custom モードからの zoomOut: decrementCustom を呼ぶ', () => {
    const zm = makeZoomMode({ mode: 'custom', customScale: 1.5 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.wrappedZoomOut());
    expect(zm.decrementCustom).toHaveBeenCalled();
  });
});

describe('fitへの自動復帰', () => {
  it('custom モードで customScale が fitScale と一致したら fit に戻る', () => {
    const zm = makeZoomMode({ mode: 'custom', customScale: 1.003, fitScale: 1.0 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    // effectiveScale ≈ fitScale なので fit に自動復帰
    expect(result.current.shouldRevertToFit).toBe(true);
  });

  it('zoomSource=longpress のときは自動復帰しない', () => {
    const zm = makeZoomMode({ mode: 'custom', customScale: 1.0, fitScale: 1.0 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 2, zoomSource: 'longpress' })
    );
    expect(result.current.shouldRevertToFit).toBe(false);
  });

  it('fit 以外のモードでは自動復帰しない (mode=dot)', () => {
    const zm = makeZoomMode({ mode: 'dot', customScale: 1.0, fitScale: 1.0 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    expect(result.current.shouldRevertToFit).toBe(false);
  });

  it('customScale が fitScale から離れているときは復帰しない', () => {
    const zm = makeZoomMode({ mode: 'custom', customScale: 1.5, fitScale: 1.0 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    expect(result.current.shouldRevertToFit).toBe(false);
  });
});

describe('effectiveScale', () => {
  it('modeScale × zoomLevel', () => {
    const zm = makeZoomMode({ mode: 'fit', modeScale: 0.75 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 2, zoomSource: 'longpress' })
    );
    expect(result.current.effectiveScale).toBeCloseTo(0.75 * 2);
  });
});

describe('toggleDotFit', () => {
  it('fit → dot に切替', () => {
    const zm = makeZoomMode({ mode: 'fit' });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.toggleDotFit());
    expect(zm.setMode).toHaveBeenCalledWith('dot');
  });

  it('dot → fit に切替', () => {
    const zm = makeZoomMode({ mode: 'dot' });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.toggleDotFit());
    expect(zm.setMode).toHaveBeenCalledWith('fit');
  });

  it('custom → dot に切替', () => {
    const zm = makeZoomMode({ mode: 'custom' });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.toggleDotFit());
    expect(zm.setMode).toHaveBeenCalledWith('dot');
  });
});

describe('canZoomIn / canZoomOut', () => {
  it('canZoomIn: effectiveScale < MAX_SCALE のとき true', () => {
    const zm = makeZoomMode({ mode: 'custom', modeScale: 4, customScale: 4 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    expect(result.current.canZoomIn).toBe(true);
  });

  it('canZoomIn: effectiveScale >= MAX_SCALE のとき false', () => {
    const zm = makeZoomMode({ mode: 'custom', modeScale: 8, customScale: 8 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    expect(result.current.canZoomIn).toBe(false);
  });

  it('canZoomOut: fit モードでは false (effectiveScale === fitScale)', () => {
    const zm = makeZoomMode({ mode: 'fit', modeScale: 0.8, fitScale: 0.8 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    expect(result.current.canZoomOut).toBe(false);
  });

  it('canZoomOut: effectiveScale > fitScale なら true', () => {
    const zm = makeZoomMode({ mode: 'custom', modeScale: 1.5, customScale: 1.5, fitScale: 0.8 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    expect(result.current.canZoomOut).toBe(true);
  });

  it('fitScale が MAX_SCALE を超えても拡大ボタンは生きている', () => {
    // 画面いっぱいに引き伸ばした極小画像。上限が絶対値 8 のままだと
    // canZoomIn（9 < 8 = false）と canZoomOut（9 > 9 = false）が同時に落ちる
    const zm = makeZoomMode({ mode: 'fit', modeScale: 9, fitScale: 9 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    expect(result.current.canZoomIn).toBe(true);
  });
});

describe('cycleMode', () => {
  it('fit → fit-width', () => {
    const zm = makeZoomMode({ mode: 'fit' });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.cycleMode());
    expect(zm.setMode).toHaveBeenCalledWith('fit-width');
  });

  it('custom → fit', () => {
    const zm = makeZoomMode({ mode: 'custom' });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.cycleMode());
    expect(zm.setMode).toHaveBeenCalledWith('fit');
  });
});

describe('黒帯許容: fitScale を下限としたズーム挙動', () => {
  it('fit からズームイン → fitScale×STEP に乗る（cover フロアしない）', () => {
    // 横長ページを縦画面で表示: fitScale=0.5, modeScale=0.5
    // next = round(0.5*1.25*100)/100 = 0.63 → そのまま（旧 coverScale 未満でも黒帯許容）
    const zm = makeZoomMode({ mode: 'fit', modeScale: 0.5, fitScale: 0.5 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.wrappedZoomIn());
    expect(zm.setMode).toHaveBeenCalledWith('custom');
    expect(zm.setCustomScale).toHaveBeenCalledWith(expect.closeTo(0.63, 5));
  });

  it('custom でズームアウト → 帯ゾーンに留まる（fitScale より十分上なら decrement）', () => {
    // fitScale=0.5, customScale=1.0 → next=0.9 > fitScale → decrement（fit に直行しない）
    const zm = makeZoomMode({ mode: 'custom', modeScale: 1.0, customScale: 1.0, fitScale: 0.5 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.wrappedZoomOut());
    expect(zm.decrementCustom).toHaveBeenCalled();
    expect(zm.setMode).not.toHaveBeenCalledWith('fit');
  });
});

describe('wrappedZoomOut 下限スナップ', () => {
  it('非 custom で結果 ≤ fitScale → setMode(fit) のみ (custom 遷移しない)', () => {
    const zm = makeZoomMode({ mode: 'fit', modeScale: 1.0, fitScale: 1.0 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.wrappedZoomOut());
    expect(zm.setMode).toHaveBeenCalledWith('fit');
    expect(zm.setCustomScale).not.toHaveBeenCalled();
  });

  it('custom で decrementCustom して fitScale 以下 → setMode(fit)', () => {
    const zm = makeZoomMode({ mode: 'custom', modeScale: 1.05, customScale: 1.05, fitScale: 1.0 });
    const { result } = renderHook(() =>
      useViewerZoomCoordinator(zm, { zoomLevel: 1, zoomSource: 'none' })
    );
    act(() => result.current.wrappedZoomOut());
    expect(zm.setMode).toHaveBeenCalledWith('fit');
  });
});

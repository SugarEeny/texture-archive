import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { clampPan, useViewerPointerGestures } from './useViewerPointerGestures';
import { VIEWER_INTERACTIVE_ATTR } from './gestureCore';
import type { ViewerZoomMode } from '../../types/viewer';

function makeEl(clientWidth: number, clientHeight: number): HTMLElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { value: clientWidth, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });
  return el;
}

function makeContent(offsetWidth: number, offsetHeight: number): HTMLElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'offsetWidth', { value: offsetWidth, configurable: true });
  Object.defineProperty(el, 'offsetHeight', { value: offsetHeight, configurable: true });
  return el;
}

describe('clampPan', () => {
  it('el が null なら pan をそのまま返す', () => {
    expect(clampPan({ x: 500, y: 500 }, 2, null, makeContent(400, 600))).toEqual({
      x: 500,
      y: 500
    });
  });

  it('content が null なら pan をそのまま返す', () => {
    expect(clampPan({ x: 500, y: 500 }, 2, makeEl(800, 600), null)).toEqual({ x: 500, y: 500 });
  });

  it('zoom=1 でコンテンツが画面より小さい場合: pan は {0,0} に固定される', () => {
    const el = makeEl(800, 600);
    const content = makeContent(400, 300);
    expect(clampPan({ x: 100, y: 100 }, 1, el, content)).toEqual({ x: 0, y: 0 });
  });

  it('zoom=2 で scaled がコンテナより大きい場合: maxX/maxY が計算される', () => {
    // container: 800x600, content: 800x600, zoom=2
    // scaledW=1600, scaledH=1200
    // maxX=(1600-800)/2=400, maxY=(1200-600)/2=300
    const el = makeEl(800, 600);
    const content = makeContent(800, 600);
    expect(clampPan({ x: 0, y: 0 }, 2, el, content)).toEqual({ x: 0, y: 0 });
    expect(clampPan({ x: 400, y: 300 }, 2, el, content)).toEqual({ x: 400, y: 300 });
    expect(clampPan({ x: -400, y: -300 }, 2, el, content)).toEqual({ x: -400, y: -300 });
  });

  it('zoom=2: x が maxX を超えたらクランプ', () => {
    const el = makeEl(800, 600);
    const content = makeContent(800, 600);
    // maxX=400
    expect(clampPan({ x: 600, y: 0 }, 2, el, content)).toEqual({ x: 400, y: 0 });
  });

  it('zoom=2: x が -maxX を下回ったらクランプ', () => {
    const el = makeEl(800, 600);
    const content = makeContent(800, 600);
    expect(clampPan({ x: -600, y: 0 }, 2, el, content)).toEqual({ x: -400, y: 0 });
  });

  it('zoom=2: y が maxY を超えたらクランプ', () => {
    const el = makeEl(800, 600);
    const content = makeContent(800, 600);
    // maxY=300
    expect(clampPan({ x: 0, y: 500 }, 2, el, content)).toEqual({ x: 0, y: 300 });
  });

  it('zoom=2: y が -maxY を下回ったらクランプ', () => {
    const el = makeEl(800, 600);
    const content = makeContent(800, 600);
    expect(clampPan({ x: 0, y: -500 }, 2, el, content)).toEqual({ x: 0, y: -300 });
  });

  it('横方向だけはみ出す場合: y のクランプ上限は 0', () => {
    // container: 800x600, content: 600x600, zoom=2
    // scaledW=1200 > 800 → maxX=(1200-800)/2=200
    // scaledH=1200 > 600 → maxY=(1200-600)/2=300
    const el = makeEl(800, 600);
    const content = makeContent(600, 600);
    expect(clampPan({ x: 300, y: 400 }, 2, el, content)).toEqual({ x: 200, y: 300 });
  });

  it('縦方向だけはみ出す場合: x のクランプ上限は 0', () => {
    // container: 800x600, content: 400x600, zoom=2
    // scaledW=800 = container → maxX=0
    // scaledH=1200 > 600 → maxY=300
    const el = makeEl(800, 600);
    const content = makeContent(400, 600);
    expect(clampPan({ x: 100, y: 400 }, 2, el, content)).toEqual({ x: 0, y: 300 });
  });
});

// ─── フック統合テスト ───────────────────────────────────────────────

function makeContainer() {
  const el = document.createElement('div');
  Object.defineProperty(el, 'getBoundingClientRect', {
    value: () => ({ left: 0, top: 0, width: 900, height: 600 }),
    configurable: true
  });
  el.setPointerCapture = vi.fn();
  return el;
}

function pointerDown(el: HTMLElement, x: number, y: number) {
  el.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      button: 0,
      pointerId: 1,
      clientX: x,
      clientY: y
    })
  );
}
function pointerMove(el: HTMLElement, x: number, y: number) {
  el.dispatchEvent(
    new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: x, clientY: y })
  );
}
function pointerUp(el: HTMLElement, x: number, y: number) {
  el.dispatchEvent(
    new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: x, clientY: y })
  );
}

function setup(zoomMode: ViewerZoomMode = 'fit') {
  const el = makeContainer();
  const elRef = { current: el };
  const contentRef = { current: null as HTMLElement | null };
  const onTap = vi.fn();
  const { result } = renderHook(() => useViewerPointerGestures(elRef, contentRef, onTap, zoomMode));
  return { el, result, onTap };
}

describe('useViewerPointerGestures - fit モード（既存動作）', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('300ms 長押しで zoomLevel が 2 になる', () => {
    const { el, result } = setup('fit');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.zoomLevel).toBe(2);
  });

  it('pointerup で zoomLevel が 1 に戻る', () => {
    const { el, result } = setup('fit');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    act(() => {
      pointerUp(el, 450, 300);
    });
    expect(result.current.zoomLevel).toBe(1);
  });

  it('300ms 未満でポインターを離したら zoom しない', () => {
    const { el, result } = setup('fit');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    act(() => {
      pointerUp(el, 450, 300);
    });
    expect(result.current.zoomLevel).toBe(1);
  });
});

describe('useViewerPointerGestures - 非fit モード（長押し拡大なし）', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fit-width: 300ms 長押ししても zoomLevel は 1 のまま', () => {
    const { el, result } = setup('fit-width');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.zoomLevel).toBe(1);
  });

  it('dot: 300ms 長押ししても zoomLevel は 1 のまま', () => {
    const { el, result } = setup('dot');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.zoomLevel).toBe(1);
  });

  it('custom: 300ms 長押ししても zoomLevel は 1 のまま', () => {
    const { el, result } = setup('custom');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.zoomLevel).toBe(1);
  });

  it('fit-width: pointerdown 直後に isDragging が true になる', () => {
    const { el, result } = setup('fit-width');
    act(() => {
      pointerDown(el, 450, 300);
    });
    expect(result.current.isDragging).toBe(true);
  });
});

describe('useViewerPointerGestures - 非fit ドラッグスクロール', () => {
  it('pointermove で scrollLeft/scrollTop が更新される', () => {
    let scrollLeft = 100;
    let scrollTop = 200;
    const el = makeContainer();
    Object.defineProperty(el, 'scrollLeft', {
      get: () => scrollLeft,
      set: (v: number) => {
        scrollLeft = v;
      },
      configurable: true
    });
    Object.defineProperty(el, 'scrollTop', {
      get: () => scrollTop,
      set: (v: number) => {
        scrollTop = v;
      },
      configurable: true
    });
    const elRef = { current: el };
    const contentRef = { current: null as HTMLElement | null };
    renderHook(() => useViewerPointerGestures(elRef, contentRef, vi.fn(), 'fit-width'));

    act(() => {
      pointerDown(el, 100, 200);
    });
    act(() => {
      pointerMove(el, 80, 190);
    });
    // dx = 80-100 = -20 → scrollLeft -= -20 → scrollLeft = 120
    // dy = 190-200 = -10 → scrollTop -= -10 → scrollTop = 210
    expect(scrollLeft).toBe(120);
    expect(scrollTop).toBe(210);
  });

  it('タップ（10px 未満の移動）→ onTap が発火する', () => {
    const { el, onTap } = setup('fit-width');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      pointerUp(el, 452, 301);
    });
    expect(onTap).toHaveBeenCalledWith('center');
  });

  it('ドラッグ（10px 以上の移動）→ onTap が発火しない', () => {
    const { el, onTap } = setup('fit-width');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      pointerMove(el, 430, 280);
    });
    act(() => {
      pointerUp(el, 430, 280);
    });
    expect(onTap).not.toHaveBeenCalled();
  });
});

describe('useViewerPointerGestures - verticalScrollActive による再アタッチ', () => {
  it('スクロール中(verticalScrollActive=true, elRef.current=null)→ページ送り切替後にタップが届く', () => {
    // スクロール中は canvasRef が null。ページ送りに切替ると el がセットされる。
    // verticalScrollActive が deps に含まれることで effect が再実行され、リスナーが貼り直される。
    const el = makeContainer();
    const elRef: { current: HTMLElement | null } = { current: null }; // 初期は null
    const contentRef = { current: null as HTMLElement | null };
    const onTap = vi.fn();

    const { rerender } = renderHook(
      ({ active }: { active: boolean }) =>
        useViewerPointerGestures(elRef, contentRef, onTap, 'fit', 'vertical', active),
      { initialProps: { active: true } }
    );

    // スクロール→ページ送りに切替: elRef.current がセットされ、verticalScrollActive が false に
    elRef.current = el;
    rerender({ active: false });

    // 中央タップ → onTap('center') が呼ばれるべき
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      pointerUp(el, 452, 301);
    });
    expect(onTap).toHaveBeenCalledWith('center');
  });

  it('paged→scroll→paged の往復後もタップが届く', () => {
    const el = makeContainer();
    const elRef: { current: HTMLElement | null } = { current: el };
    const contentRef = { current: null as HTMLElement | null };
    const onTap = vi.fn();

    const { rerender } = renderHook(
      ({ active }: { active: boolean }) =>
        useViewerPointerGestures(elRef, contentRef, onTap, 'fit', 'vertical', active),
      { initialProps: { active: false } } // 最初はページ送り
    );

    // scroll に切替（el が外される想定だが ref 自体は残る）
    rerender({ active: true });
    // 再びページ送りに切替
    rerender({ active: false });

    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      pointerUp(el, 452, 301);
    });
    expect(onTap).toHaveBeenCalledWith('center');
  });
});

describe('useViewerPointerGestures - fit モードのタップ・ドラッグ', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('水平 60px 左方向ドラッグでもページ送りは発火せず onTap も呼ばれない（PC スワイプ無効）', () => {
    const { el, onTap } = setup('fit');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      pointerUp(el, 390, 302);
    });
    expect(onTap).not.toHaveBeenCalled();
  });

  it('水平 60px 右方向ドラッグでも onTap が呼ばれない（PC スワイプ無効）', () => {
    const { el, onTap } = setup('fit');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      pointerUp(el, 510, 302);
    });
    expect(onTap).not.toHaveBeenCalled();
  });

  it('中央 5px 未満のタップ → onTap("center") を呼ぶ', () => {
    const { el, onTap } = setup('fit');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      pointerUp(el, 452, 301);
    });
    expect(onTap).toHaveBeenCalledWith('center');
  });

  it('中間距離 20px の移動 → onTap を呼ばない（誤発火防止）', () => {
    const { el, onTap } = setup('fit');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      pointerUp(el, 470, 302);
    });
    expect(onTap).not.toHaveBeenCalled();
  });

  it('縦方向支配的な移動（dx=20, dy=62）→ onTap を呼ばない', () => {
    const { el, onTap } = setup('fit');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      pointerUp(el, 470, 362);
    });
    expect(onTap).not.toHaveBeenCalled();
  });

  it('長押し（300ms）後に大きく動かして離す → ズーム解除のみ、onTap は呼ばれない', () => {
    const { el, onTap, result } = setup('fit');
    act(() => {
      pointerDown(el, 450, 300);
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    act(() => {
      pointerUp(el, 390, 302);
    });
    expect(result.current.zoomLevel).toBe(1);
    expect(onTap).not.toHaveBeenCalled();
  });
});

describe('useViewerPointerGestures - 操作部品（VIEWER_INTERACTIVE_ATTR）の除外', () => {
  it('操作部品の中で始まったポインタでは setPointerCapture も onTap も呼ばれない', () => {
    const { el, onTap } = setup('fit');
    const button = document.createElement('button');
    button.setAttribute(VIEWER_INTERACTIVE_ATTR, '');
    el.appendChild(button);

    act(() => {
      button.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          button: 0,
          pointerId: 9,
          clientX: 450,
          clientY: 300
        })
      );
    });
    act(() => {
      // ドラッグでボタンの外（el 自身）に出た想定でも、down 時の pointerId で素通しが続く
      el.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: 9, clientX: 452, clientY: 301 })
      );
    });

    expect(el.setPointerCapture).not.toHaveBeenCalled();
    expect(onTap).not.toHaveBeenCalled();
  });
});

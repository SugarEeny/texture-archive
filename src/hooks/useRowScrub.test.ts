import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRowScrub } from './useRowScrub';

/**
 * 要素の getBoundingClientRect をスタブし、setPointerCapture をモックした div を返す。
 */
function makeRow(left = 0, width = 200, top = 100, height = 40): HTMLElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'getBoundingClientRect', {
    value: () => ({ left, width, right: left + width, top, bottom: top + height, height }),
    configurable: true
  });
  el.setPointerCapture = vi.fn();
  el.releasePointerCapture = vi.fn();
  return el;
}

function ptrDown(el: HTMLElement, x: number, y = 110, id = 1) {
  el.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      button: 0,
      pointerId: id,
      clientX: x,
      clientY: y
    })
  );
}
function ptrMove(el: HTMLElement, x: number, y = 110, id = 1) {
  el.dispatchEvent(
    new PointerEvent('pointermove', { bubbles: true, pointerId: id, clientX: x, clientY: y })
  );
}
function ptrUp(el: HTMLElement, x: number, y = 110, id = 1) {
  el.dispatchEvent(
    new PointerEvent('pointerup', { bubbles: true, pointerId: id, clientX: x, clientY: y })
  );
}

describe('useRowScrub', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    const el = makeRow(0, 200);
    const onSeek = vi.fn();
    const elRef = { current: el };
    const { result } = renderHook(() => useRowScrub(elRef, onSeek));
    return { el, onSeek, result };
  }

  it('初期状態: scrubbing=false, scrubFraction=null', () => {
    const { result } = setup();
    expect(result.current.scrubbing).toBe(false);
    expect(result.current.scrubFraction).toBeNull();
  });

  it('250ms 保持後に scrubbing=true になる', () => {
    const { el, result } = setup();
    act(() => {
      ptrDown(el, 100);
    });
    expect(result.current.scrubbing).toBe(false);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current.scrubbing).toBe(true);
  });

  it('scrubbing 成立後 pointermove で scrubFraction が更新される', () => {
    const { el, result } = setup();
    act(() => {
      ptrDown(el, 0);
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    // clientX=100, rect.left=0, rect.width=200 → fraction=0.5
    act(() => {
      ptrMove(el, 100);
    });
    expect(result.current.scrubFraction).toBeCloseTo(0.5);
  });

  it('scrubbing 成立後 pointerup で onSeek が呼ばれる', () => {
    const { el, onSeek, result } = setup();
    act(() => {
      ptrDown(el, 0);
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    act(() => {
      ptrMove(el, 100);
    }); // fraction=0.5
    act(() => {
      ptrUp(el, 100);
    });
    expect(onSeek).toHaveBeenCalledWith(0.5);
    expect(result.current.scrubbing).toBe(false);
    expect(result.current.scrubFraction).toBeNull();
  });

  it('scrubbing 成立前に pointerup（短タップ）→ onSeek は呼ばれない', () => {
    const { el, onSeek } = setup();
    act(() => {
      ptrDown(el, 100);
    });
    act(() => {
      vi.advanceTimersByTime(100);
    }); // 250ms 未満
    act(() => {
      ptrUp(el, 100);
    });
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('成立前に縦移動 > 閾値 → タイマー解除、scrubbing にならない', () => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 200 }),
      configurable: true
    });
    el.setPointerCapture = vi.fn();
    el.releasePointerCapture = vi.fn();
    const onSeek = vi.fn();
    const { result } = renderHook(() => useRowScrub({ current: el }, onSeek));
    act(() => {
      el.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          button: 0,
          pointerId: 1,
          clientX: 100,
          clientY: 0
        })
      );
    });
    act(() => {
      // Y 方向に 15px 移動（閾値 10px 超）
      el.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: 102, clientY: 15 })
      );
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current.scrubbing).toBe(false);
    act(() => {
      el.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: 100, clientY: 15 })
      );
    });
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('スクラブ後 consumeSuppressedClick が 1 回 true を返し、2 回目は false', () => {
    const { el, result } = setup();
    act(() => {
      ptrDown(el, 0);
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    act(() => {
      ptrUp(el, 100);
    });
    let first: boolean;
    let second: boolean;
    act(() => {
      first = result.current.consumeSuppressedClick();
    });
    act(() => {
      second = result.current.consumeSuppressedClick();
    });
    expect(first!).toBe(true);
    expect(second!).toBe(false);
  });

  it('短タップでは consumeSuppressedClick が false のまま', () => {
    const { el, result } = setup();
    act(() => {
      ptrDown(el, 100);
    });
    act(() => {
      ptrUp(el, 100);
    });
    let val: boolean;
    act(() => {
      val = result.current.consumeSuppressedClick();
    });
    expect(val!).toBe(false);
  });

  it('fraction は 0–1 にクランプされる（左端外 → 0、右端外 → 1）', () => {
    const { el, onSeek } = setup();
    act(() => {
      ptrDown(el, 0);
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    act(() => {
      ptrMove(el, -50);
    }); // rect.left=0 → fraction=-0.25 → clamp 0
    act(() => {
      ptrUp(el, -50);
    });
    expect(onSeek).toHaveBeenCalledWith(0);
  });

  it('non-primary ボタン（右クリック）では scrubbing にならない', () => {
    const el = makeRow();
    const onSeek = vi.fn();
    const { result } = renderHook(() => useRowScrub({ current: el }, onSeek));
    act(() => {
      el.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          button: 2,
          pointerId: 1,
          clientX: 100,
          clientY: 0
        })
      );
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current.scrubbing).toBe(false);
  });

  it('el が null のときハンドラが何もしない', () => {
    const onSeek = vi.fn();
    expect(() => {
      renderHook(() => useRowScrub({ current: null }, onSeek));
      vi.advanceTimersByTime(500);
    }).not.toThrow();
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('スクラブ成立後、行の bounding rect 外（上/下）で離した場合は onSeek を呼ばない', () => {
    // makeRow: top=100, bottom=140
    const { el, onSeek } = setup();
    act(() => {
      ptrDown(el, 0, 110);
    }); // 行内でプレス
    act(() => {
      vi.advanceTimersByTime(250);
    });
    act(() => {
      ptrMove(el, 100, 110);
    });
    // clientY=200 → bottom(140)より外
    act(() => {
      ptrUp(el, 100, 200);
    });
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('スクラブ成立後、行の bounding rect 内で離した場合は onSeek を呼ぶ', () => {
    // makeRow: top=100, bottom=140 → clientY=120 は範囲内
    const { el, onSeek } = setup();
    act(() => {
      ptrDown(el, 0, 110);
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    act(() => {
      ptrMove(el, 100, 120);
    });
    act(() => {
      ptrUp(el, 100, 120);
    });
    expect(onSeek).toHaveBeenCalledWith(0.5);
  });

  it('スクラブ成立後、bounding rect 外で離したら後続 click を抑止する（consumeSuppressedClick=true）', () => {
    // makeRow: top=100, bottom=140 → clientY=200 は範囲外（下）
    const { el, onSeek, result } = setup();
    act(() => {
      ptrDown(el, 0, 110);
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    act(() => {
      ptrMove(el, 100, 110);
    });
    act(() => {
      ptrUp(el, 100, 200);
    }); // 枠外でリリース
    expect(onSeek).not.toHaveBeenCalled();
    let suppressed: boolean;
    act(() => {
      suppressed = result.current.consumeSuppressedClick();
    });
    expect(suppressed!).toBe(true);
  });

  it('スクラブ成立後の touchmove は default を抑止する（縦スクロール防止）', () => {
    const { el } = setup();
    act(() => {
      ptrDown(el, 0);
    });
    act(() => {
      vi.advanceTimersByTime(250);
    }); // 確立
    const ev = new Event('touchmove', { cancelable: true, bubbles: true });
    act(() => {
      el.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(true);
  });

  it('スクラブ成立前の touchmove は default を抑止しない（スクロール優先）', () => {
    const { el } = setup();
    act(() => {
      ptrDown(el, 0);
    }); // タイマー進めず＝未確立
    const ev = new Event('touchmove', { cancelable: true, bubbles: true });
    act(() => {
      el.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(false);
  });

  it('外部（カードスワイプ等）からの pointercancel 後は consumeSuppressedClick が1度だけ true を返す', () => {
    const { el, onSeek, result } = setup();
    act(() => {
      ptrDown(el, 100);
    });
    act(() => {
      el.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 }));
    });
    expect(result.current.scrubbing).toBe(false);
    expect(onSeek).not.toHaveBeenCalled();
    let first: boolean;
    let second: boolean;
    act(() => {
      first = result.current.consumeSuppressedClick();
    });
    act(() => {
      second = result.current.consumeSuppressedClick();
    });
    expect(first!).toBe(true);
    expect(second!).toBe(false);
  });
});

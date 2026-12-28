import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoGestures } from './useVideoGestures';

function makeEl() {
  const el = document.createElement('video') as unknown as HTMLElement;
  Object.defineProperty(el, 'getBoundingClientRect', {
    value: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    configurable: true
  });
  return el;
}

function firePointer(el: HTMLElement, type: 'pointerdown' | 'pointerup', opts: PointerEventInit) {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, ...opts }));
}

function setup() {
  const el = makeEl();
  const ref = { current: el };
  const onSingleTap = vi.fn();
  const onSeek = vi.fn();
  renderHook(() => useVideoGestures(ref, { onSingleTap, onSeek }));
  return { el, onSingleTap, onSeek };
}

describe('useVideoGestures', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('左クリック（button:0）の pointerdown→pointerup で onSingleTap が呼ばれる', () => {
    const { el, onSingleTap } = setup();
    act(() => {
      firePointer(el, 'pointerdown', {
        pointerType: 'mouse',
        button: 0,
        clientX: 100,
        clientY: 100
      });
    });
    act(() => {
      firePointer(el, 'pointerup', { pointerType: 'mouse', button: 0, clientX: 100, clientY: 100 });
    });
    expect(onSingleTap).toHaveBeenCalledTimes(1);
  });

  it('右クリック（button:2）の pointerdown→pointerup で onSingleTap が呼ばれない', () => {
    const { el, onSingleTap } = setup();
    act(() => {
      firePointer(el, 'pointerdown', {
        pointerType: 'mouse',
        button: 2,
        clientX: 100,
        clientY: 100
      });
    });
    act(() => {
      firePointer(el, 'pointerup', { pointerType: 'mouse', button: 2, clientX: 100, clientY: 100 });
    });
    expect(onSingleTap).not.toHaveBeenCalled();
  });

  it('中クリック（button:1）の pointerdown→pointerup で onSingleTap が呼ばれない', () => {
    const { el, onSingleTap } = setup();
    act(() => {
      firePointer(el, 'pointerdown', {
        pointerType: 'mouse',
        button: 1,
        clientX: 100,
        clientY: 100
      });
    });
    act(() => {
      firePointer(el, 'pointerup', { pointerType: 'mouse', button: 1, clientX: 100, clientY: 100 });
    });
    expect(onSingleTap).not.toHaveBeenCalled();
  });

  describe('rotation=90 (iOS CSS 擬似回転)', () => {
    // 動画画面: 縦ロック portrait (W=390, H=844)
    // 回転後ビジュアル bbox: width=390, height=844
    // ダブルタップのシーク方向は要素ローカル x (=sy) で判定
    function makeElRotated() {
      const el = document.createElement('video') as unknown as HTMLElement;
      Object.defineProperty(el, 'getBoundingClientRect', {
        value: () => ({ left: 0, top: 0, width: 390, height: 844 }),
        configurable: true
      });
      return el;
    }

    function setupRotated() {
      const el = makeElRotated();
      const ref = { current: el };
      const onSingleTap = vi.fn();
      const onSeek = vi.fn();
      renderHook(() => useVideoGestures(ref, { onSingleTap, onSeek }, 90));
      return { el, onSingleTap, onSeek };
    }

    function doubleTap(el: HTMLElement, x: number, y: number) {
      firePointer(el, 'pointerdown', { pointerType: 'touch', clientX: x, clientY: y });
      firePointer(el, 'pointerup', { pointerType: 'touch', clientX: x, clientY: y });
      act(() => {
        vi.advanceTimersByTime(100);
      }); // 2本目が within DOUBLE_MS
      firePointer(el, 'pointerdown', { pointerType: 'touch', clientX: x, clientY: y });
      firePointer(el, 'pointerup', { pointerType: 'touch', clientX: x, clientY: y });
      act(() => {
        vi.advanceTimersByTime(300);
      }); // タイマー完了
    }

    it('画面上端ダブルタップ → seek(-1) 後退（landscape left）', () => {
      const { el, onSeek } = setupRotated();
      act(() => {
        doubleTap(el, 195, 50);
      }); // sy=50 < 844/3 ≈ 281 → left → -1
      expect(onSeek).toHaveBeenCalledWith(-1);
    });

    it('画面下端ダブルタップ → seek(+1) 早送り（landscape right）', () => {
      const { el, onSeek } = setupRotated();
      act(() => {
        doubleTap(el, 195, 794);
      }); // sy=794 > 844*2/3 ≈ 563 → right → +1
      expect(onSeek).toHaveBeenCalledWith(1);
    });

    it('画面中央ダブルタップ → onSingleTap', () => {
      const { el, onSingleTap } = setupRotated();
      act(() => {
        doubleTap(el, 195, 422);
      }); // sy=422 (center) → seek=0 → onSingleTap
      expect(onSingleTap).toHaveBeenCalled();
    });
  });
});

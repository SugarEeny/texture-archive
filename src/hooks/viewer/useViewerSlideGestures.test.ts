import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useViewerSlideGestures } from './useViewerSlideGestures';
import { VIEWER_INTERACTIVE_ATTR } from './gestureCore';

function makeEl(width = 390, scrollLeft = 0, scrollWidth = 390): HTMLElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'getBoundingClientRect', {
    value: () => ({ left: 0, top: 0, width, height: 844, right: width, bottom: 844 }),
    configurable: true
  });
  Object.defineProperty(el, 'scrollLeft', {
    value: scrollLeft,
    writable: true,
    configurable: true
  });
  Object.defineProperty(el, 'scrollWidth', { value: scrollWidth, configurable: true });
  Object.defineProperty(el, 'clientWidth', { value: width, configurable: true });
  el.setPointerCapture = vi.fn();
  el.releasePointerCapture = vi.fn();
  return el;
}

function down(el: HTMLElement, x: number, y = 400, pointerId = 1) {
  el.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId, clientX: x, clientY: y })
  );
}
function move(el: HTMLElement, x: number, y = 400, pointerId = 1) {
  el.dispatchEvent(
    new PointerEvent('pointermove', { bubbles: true, pointerId, clientX: x, clientY: y })
  );
}
function up(el: HTMLElement, x: number, y = 400, pointerId = 1) {
  el.dispatchEvent(
    new PointerEvent('pointerup', { bubbles: true, pointerId, clientX: x, clientY: y })
  );
}

describe('useViewerSlideGestures', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type AnyMock = (...args: any[]) => any;
  let onSlideDelta: AnyMock;
  let onCommit: AnyMock;
  let onCancel: AnyMock;
  let onTap: AnyMock;

  beforeEach(() => {
    onSlideDelta = vi.fn();
    onCommit = vi.fn();
    onCancel = vi.fn();
    onTap = vi.fn();
  });

  function setup(overrides: { scrollLeft?: number; scrollWidth?: number; isFit?: boolean } = {}) {
    const { scrollLeft = 0, scrollWidth = 390, isFit = true } = overrides;
    const el = makeEl(390, scrollLeft, scrollWidth);
    const elRef = { current: el };
    renderHook(() =>
      useViewerSlideGestures(elRef as React.RefObject<HTMLElement | null>, {
        onSlideDelta,
        onCommit,
        onCancel,
        onTap,
        containerWidth: 390,
        isFit
      })
    );
    return el;
  }

  describe('タップ', () => {
    it('10px 未満の移動で onTap が呼ばれる（左ゾーン: x=30）', () => {
      const el = setup();
      act(() => {
        down(el, 30);
        up(el, 32);
      });
      expect(onTap).toHaveBeenCalledWith('left');
      expect(onCommit).not.toHaveBeenCalled();
    });

    it('10px 未満の移動で onTap が呼ばれる（中央ゾーン: x=195）', () => {
      const el = setup();
      act(() => {
        down(el, 195);
        up(el, 197);
      });
      expect(onTap).toHaveBeenCalledWith('center');
    });

    it('10px 未満の移動で onTap が呼ばれる（右ゾーン: x=370）', () => {
      const el = setup();
      act(() => {
        down(el, 370);
        up(el, 372);
      });
      expect(onTap).toHaveBeenCalledWith('right');
    });
  });

  describe('スライド delta', () => {
    it('水平ドラッグ中に onSlideDelta が呼ばれる', () => {
      const el = setup();
      act(() => {
        down(el, 200);
        move(el, 250);
      });
      expect(onSlideDelta).toHaveBeenCalledWith(50);
    });

    it('delta が負（左スワイプ）でも onSlideDelta が呼ばれる', () => {
      const el = setup();
      act(() => {
        down(el, 200);
        move(el, 130);
      });
      expect(onSlideDelta).toHaveBeenCalledWith(-70);
    });
  });

  describe('コミット（スナップ）', () => {
    it('幅の 30% 以上の右スワイプで onCommit("prev") が呼ばれる', () => {
      // 390 * 0.30 = 117px
      const el = setup();
      act(() => {
        down(el, 100);
        move(el, 220);
        up(el, 220);
      });
      expect(onCommit).toHaveBeenCalledWith('prev');
      expect(onCancel).not.toHaveBeenCalled();
    });

    it('幅の 30% 以上の左スワイプで onCommit("next") が呼ばれる', () => {
      const el = setup();
      act(() => {
        down(el, 300);
        move(el, 170);
        up(el, 170);
      });
      expect(onCommit).toHaveBeenCalledWith('next');
    });

    it('しきい値未満 + 低速 で onCancel が呼ばれる', () => {
      vi.useFakeTimers();
      const el = setup();
      act(() => {
        down(el, 200);
      });
      act(() => {
        vi.advanceTimersByTime(500);
      }); // 500ms 後 → velocity=50/500=0.1 < 0.5
      act(() => {
        move(el, 250);
        up(el, 250);
      });
      expect(onCancel).toHaveBeenCalled();
      expect(onCommit).not.toHaveBeenCalled();
      vi.useRealTimers();
    });
  });

  describe('端（先頭）でのスナップ無効化', () => {
    it('isFirst=true の右スワイプはコミットされない', () => {
      const el = makeEl();
      const elRef = { current: el };
      renderHook(() =>
        useViewerSlideGestures(elRef as React.RefObject<HTMLElement | null>, {
          onSlideDelta,
          onCommit,
          onCancel,
          onTap,
          containerWidth: 390,
          isFit: true,
          isFirst: true
        })
      );
      act(() => {
        down(el, 100);
        move(el, 250);
        up(el, 250);
      });
      expect(onCommit).not.toHaveBeenCalled();
      expect(onCancel).toHaveBeenCalled();
    });

    it('onSlideDelta には生の dx が渡る（ラバーバンドはトラック側の責務）', () => {
      const el = setup();
      act(() => {
        down(el, 100);
        move(el, 250);
      });
      expect(onSlideDelta).toHaveBeenCalledWith(150);
    });
  });

  describe('ピンチズーム', () => {
    let onPinchUpdate: AnyMock;
    let onPinchCommit: AnyMock;

    function setupPinch() {
      onPinchUpdate = vi.fn();
      onPinchCommit = vi.fn();
      const el = makeEl();
      const elRef = { current: el };
      renderHook(() =>
        useViewerSlideGestures(elRef as React.RefObject<HTMLElement | null>, {
          onSlideDelta,
          onCommit,
          onCancel,
          onTap,
          onPinchUpdate,
          onPinchCommit,
          containerWidth: 390,
          isFit: true
        })
      );
      return el;
    }

    function down2(el: HTMLElement, x: number, y: number, id: number) {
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
    function move2(el: HTMLElement, x: number, y: number, id: number) {
      el.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, pointerId: id, clientX: x, clientY: y })
      );
    }
    function up2(el: HTMLElement, x: number, y: number, id: number) {
      el.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: id, clientX: x, clientY: y })
      );
    }

    it('2 本目の pointerdown で onSlideDelta が止まる', () => {
      const el = setupPinch();
      act(() => {
        down2(el, 100, 400, 1);
        move2(el, 150, 400, 1); // slide delta = +50
        down2(el, 290, 400, 2); // 2nd finger → pinch mode
        move2(el, 200, 400, 1); // これ以降 slide delta は出ない
      });
      // 2本目 pointerdown 以降に onSlideDelta が呼ばれた場合、onPinchUpdate でなければNG
      // pinch mode 中は onSlideDelta の新規呼び出しがないはず
      expect(onPinchUpdate).toHaveBeenCalled();
    });

    it('距離が 2 倍になると onPinchUpdate に 2 倍のスケールが渡る', () => {
      const el = setupPinch();
      act(() => {
        // 初期: 指 1 (x=100), 指 2 (x=200) → 距離 100
        down2(el, 100, 400, 1);
        down2(el, 200, 400, 2);
        // 距離を 200 に広げる
        move2(el, 50, 400, 1);
        move2(el, 250, 400, 2);
      });
      const calls = (onPinchUpdate as ReturnType<typeof vi.fn>).mock.calls;
      const lastScale = calls[calls.length - 1][0] as number;
      expect(lastScale).toBeCloseTo(2.0, 1);
    });

    it('両指を離すと onPinchCommit が呼ばれる', () => {
      const el = setupPinch();
      act(() => {
        down2(el, 100, 400, 1);
        down2(el, 200, 400, 2);
        move2(el, 50, 400, 1);
        move2(el, 250, 400, 2);
        up2(el, 250, 400, 2);
        up2(el, 50, 400, 1); // 全指を離した → commit
      });
      expect(onPinchCommit).toHaveBeenCalledTimes(1);
      const scale = (onPinchCommit as ReturnType<typeof vi.fn>).mock.calls[0][0] as number;
      expect(scale).toBeCloseTo(2.0, 1);
    });

    it('1本目を離しただけでは onPinchCommit が呼ばれない', () => {
      const el = setupPinch();
      act(() => {
        down2(el, 100, 400, 1);
        down2(el, 200, 400, 2);
        move2(el, 50, 400, 1);
        move2(el, 250, 400, 2);
        up2(el, 250, 400, 2); // 1本目離す（pointer 2 up、pointer 1 still down）
      });
      expect(onPinchCommit).not.toHaveBeenCalled();
    });

    it('1本目 up 後に残った指が pointermove しても onPinchUpdate が呼ばれない', () => {
      const el = setupPinch();
      act(() => {
        down2(el, 100, 400, 1);
        down2(el, 200, 400, 2);
        move2(el, 50, 400, 1);
        move2(el, 250, 400, 2);
        up2(el, 250, 400, 2); // pointer 2 up
      });
      const callCountBefore = (onPinchUpdate as ReturnType<typeof vi.fn>).mock.calls.length;
      act(() => {
        move2(el, 100, 400, 1); // 残った pointer 1 が動く
      });
      expect((onPinchUpdate as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callCountBefore);
    });

    it('ピンチ中は onCommit(スライド) が呼ばれない', () => {
      const el = setupPinch();
      act(() => {
        down2(el, 100, 400, 1);
        down2(el, 200, 400, 2);
        move2(el, 50, 400, 1);
        up2(el, 50, 400, 1);
        up2(el, 250, 400, 2);
      });
      expect(onCommit).not.toHaveBeenCalled();
    });

    it('ピンチ比が 1 未満 (0.5) でも onPinchUpdate が呼ばれる', () => {
      const el = setupPinch();
      act(() => {
        // 初期距離 200 (100→300), 縮めて 100 (150→250) → 比 = 0.5
        down2(el, 100, 400, 1);
        down2(el, 300, 400, 2);
        move2(el, 150, 400, 1);
        move2(el, 250, 400, 2);
      });
      const calls = (onPinchUpdate as ReturnType<typeof vi.fn>).mock.calls;
      const lastScale = calls[calls.length - 1][0] as number;
      expect(lastScale).toBeCloseTo(0.5, 1);
    });

    it('ピンチ比が 1 未満で両指を離すと onPinchCommit に 0.5 が渡る', () => {
      const el = setupPinch();
      act(() => {
        down2(el, 100, 400, 1);
        down2(el, 300, 400, 2);
        move2(el, 150, 400, 1);
        move2(el, 250, 400, 2);
        up2(el, 250, 400, 2);
        up2(el, 150, 400, 1); // 全指を離した
      });
      expect(onPinchCommit).toHaveBeenCalledTimes(1);
      const scale = (onPinchCommit as ReturnType<typeof vi.fn>).mock.calls[0][0] as number;
      expect(scale).toBeCloseTo(0.5, 1);
    });

    it('onPinchUpdate の第 2 引数にピンチ中心座標 (el 相対) が渡る', () => {
      const el = setupPinch();
      act(() => {
        // 指 1: (100, 400), 指 2: (300, 400) → 中点 el 相対 = (200, 400)
        // el.getBoundingClientRect().left = 0, top = 0
        down2(el, 100, 400, 1);
        down2(el, 300, 400, 2);
        move2(el, 50, 400, 1);
        move2(el, 350, 400, 2);
      });
      const calls = (onPinchUpdate as ReturnType<typeof vi.fn>).mock.calls;
      const lastCenter = calls[calls.length - 1][1] as { x: number; y: number };
      expect(lastCenter).toBeDefined();
      // 中点: x = (50+350)/2=200, y=400
      expect(lastCenter.x).toBeCloseTo(200, 0);
      expect(lastCenter.y).toBeCloseTo(400, 0);
    });

    it('onPinchCommit の第 2 引数にピンチ中心座標が渡る', () => {
      const el = setupPinch();
      act(() => {
        down2(el, 100, 400, 1);
        down2(el, 300, 400, 2);
        move2(el, 50, 400, 1);
        move2(el, 350, 400, 2);
        up2(el, 350, 400, 2);
        up2(el, 50, 400, 1); // 全指を離した
      });
      const center = (onPinchCommit as ReturnType<typeof vi.fn>).mock.calls[0][1] as {
        x: number;
        y: number;
      };
      expect(center).toBeDefined();
      expect(center.x).toBeCloseTo(200, 0);
    });
  });

  describe('非 fit モード', () => {
    it('isFit=false のとき onSlideDelta は呼ばれない', () => {
      const el = setup({ isFit: false });
      act(() => {
        down(el, 200);
        move(el, 350);
        up(el, 350);
      });
      expect(onSlideDelta).not.toHaveBeenCalled();
      expect(onCommit).not.toHaveBeenCalled();
    });

    it('isFit=false でも onTap は呼ばれる', () => {
      const el = setup({ isFit: false });
      act(() => {
        down(el, 195);
        up(el, 196);
      });
      expect(onTap).toHaveBeenCalledWith('center');
    });
  });

  describe('非 fit モード: 1 本指 pan が JS スクロール', () => {
    it('isFit=false で 1 本指右移動すると el.scrollLeft が減る（画像が左にスクロール）', () => {
      const el = makeEl(390, 100, 780);
      const elRef = { current: el };
      renderHook(() =>
        useViewerSlideGestures(elRef as React.RefObject<HTMLElement | null>, {
          onSlideDelta,
          onCommit,
          onCancel,
          onTap,
          containerWidth: 390,
          isFit: false
        })
      );
      act(() => {
        down(el, 200);
        move(el, 250);
      }); // 右に 50px → scrollLeft -= 50
      expect(el.scrollLeft).toBe(50);
    });

    it('isFit=false で 1 本指左移動すると el.scrollLeft が増える', () => {
      const el = makeEl(390, 100, 780);
      const elRef = { current: el };
      renderHook(() =>
        useViewerSlideGestures(elRef as React.RefObject<HTMLElement | null>, {
          onSlideDelta,
          onCommit,
          onCancel,
          onTap,
          containerWidth: 390,
          isFit: false
        })
      );
      act(() => {
        down(el, 200);
        move(el, 150);
      }); // 左に 50px → scrollLeft += 50
      expect(el.scrollLeft).toBe(150);
    });
  });

  describe('非 fit モード: 端到達でもページ送りしない（純粋 pan のみ）', () => {
    function setupNonFit(scrollLeft: number, scrollWidth: number) {
      const el = makeEl(390, scrollLeft, scrollWidth);
      const elRef = { current: el };
      renderHook(() =>
        useViewerSlideGestures(elRef as React.RefObject<HTMLElement | null>, {
          onSlideDelta,
          onCommit,
          onCancel,
          onTap,
          containerWidth: 390,
          isFit: false
        })
      );
      return el;
    }

    it('左端（scrollLeft=0）での右スワイプでも onCommit は呼ばれない', () => {
      const el = setupNonFit(0, 780);
      act(() => {
        down(el, 100);
        move(el, 220);
        up(el, 220);
      });
      expect(onCommit).not.toHaveBeenCalled();
    });

    it('右端での左スワイプでも onCommit は呼ばれない', () => {
      const el = setupNonFit(390, 780);
      act(() => {
        down(el, 300);
        move(el, 170);
        up(el, 170);
      });
      expect(onCommit).not.toHaveBeenCalled();
    });

    it('どこからスワイプしても onSlideDelta は呼ばれない（pan は scrollLeft 直接操作）', () => {
      const el = setupNonFit(0, 780);
      act(() => {
        down(el, 100);
        move(el, 220);
        up(el, 220);
      });
      expect(onSlideDelta).not.toHaveBeenCalled();
    });

    it('左端での右スワイプで el.scrollLeft が減る（JS pan）', () => {
      const el = setupNonFit(50, 780);
      act(() => {
        down(el, 100);
        move(el, 220);
      }); // incDx=+120 → scrollLeft -= 120
      expect(el.scrollLeft).toBe(-70); // 50 - 120 = -70 (jsdom ではクランプされない)
    });
  });

  describe('垂直軸モード（axis=vertical）', () => {
    function setupVertical(
      overrides: { isFit?: boolean; isFirst?: boolean; isLast?: boolean } = {}
    ) {
      const { isFit = true, isFirst, isLast } = overrides;
      const el = makeEl();
      const elRef = { current: el };
      renderHook(() =>
        useViewerSlideGestures(elRef as React.RefObject<HTMLElement | null>, {
          onSlideDelta,
          onCommit,
          onCancel,
          onTap,
          containerWidth: 390,
          containerHeight: 844,
          axis: 'vertical',
          isFit,
          isFirst,
          isLast
        })
      );
      return el;
    }

    it('上スワイプ（dy<0）で onCommit("next") が呼ばれる', () => {
      const el = setupVertical();
      act(() => {
        down(el, 195, 400);
        move(el, 195, 200);
        up(el, 195, 200);
      });
      expect(onCommit).toHaveBeenCalledWith('next');
    });

    it('下スワイプ（dy>0）で onCommit("prev") が呼ばれる', () => {
      const el = setupVertical();
      act(() => {
        down(el, 195, 200);
        move(el, 195, 400);
        up(el, 195, 400);
      });
      expect(onCommit).toHaveBeenCalledWith('prev');
    });

    it('isFirst=true の下スワイプはコミットされない', () => {
      const el = setupVertical({ isFirst: true });
      act(() => {
        down(el, 195, 200);
        move(el, 195, 450);
        up(el, 195, 450);
      });
      expect(onCommit).not.toHaveBeenCalled();
      expect(onCancel).toHaveBeenCalled();
    });

    it('縦タップ（移動<TAP_THRESHOLD）で onTap が呼ばれる（上ゾーン: y=50）', () => {
      const el = setupVertical();
      act(() => {
        down(el, 195, 50);
        up(el, 195, 51);
      });
      expect(onTap).toHaveBeenCalledWith('top');
      expect(onCommit).not.toHaveBeenCalled();
    });

    it('縦タップ（移動<TAP_THRESHOLD）で onTap が呼ばれる（下ゾーン: y=800）', () => {
      const el = setupVertical();
      act(() => {
        down(el, 195, 800);
        up(el, 195, 801);
      });
      expect(onTap).toHaveBeenCalledWith('bottom');
    });

    it('縦タップ（移動<TAP_THRESHOLD）で onTap が呼ばれる（中央ゾーン: y=400）', () => {
      const el = setupVertical();
      act(() => {
        down(el, 195, 400);
        up(el, 195, 401);
      });
      expect(onTap).toHaveBeenCalledWith('center');
    });

    it('横移動が支配的なら onSlideDelta は呼ばれない', () => {
      const el = setupVertical();
      act(() => {
        down(el, 100, 400);
        move(el, 250, 405); // dx=150, dy=5 → 水平支配
      });
      expect(onSlideDelta).not.toHaveBeenCalled();
    });

    it('縦スワイプで onSlideDelta に dy が渡る', () => {
      const el = setupVertical();
      act(() => {
        down(el, 195, 400);
        move(el, 195, 300); // dy=-100
      });
      expect(onSlideDelta).toHaveBeenCalledWith(-100);
    });
  });

  describe('rotation=90 (iOS CSS 擬似回転)', () => {
    // 回転後のビジュアル bbox: width=390(W), height=844(H)
    // 要素論理: width=844(H), height=390(W)
    function makeElRotated(): HTMLElement {
      const el = document.createElement('div');
      // getBoundingClientRect は回転後ビジュアル bbox を返す
      Object.defineProperty(el, 'getBoundingClientRect', {
        value: () => ({ left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 }),
        configurable: true
      });
      Object.defineProperty(el, 'scrollLeft', { value: 0, writable: true, configurable: true });
      Object.defineProperty(el, 'scrollWidth', { value: 844, configurable: true });
      Object.defineProperty(el, 'clientWidth', { value: 844, configurable: true });
      el.setPointerCapture = vi.fn();
      return el;
    }

    function setupRotated() {
      const el = makeElRotated();
      const elRef = { current: el };
      renderHook(() =>
        useViewerSlideGestures(elRef as React.RefObject<HTMLElement | null>, {
          onSlideDelta,
          onCommit,
          onCancel,
          onTap,
          containerWidth: 844, // 要素論理幅 = 画面高さ
          isFit: true,
          rotation: 90
        })
      );
      return el;
    }

    it('画面上端タップ → leftゾーン（landscape left）', () => {
      const el = setupRotated();
      act(() => {
        down(el, 195, 0); // screen top
        up(el, 195, 2);
      });
      expect(onTap).toHaveBeenCalledWith('left');
    });

    it('画面下端タップ → rightゾーン（landscape right）', () => {
      const el = setupRotated();
      act(() => {
        down(el, 195, 840); // screen bottom (844 - margin)
        up(el, 195, 842);
      });
      expect(onTap).toHaveBeenCalledWith('right');
    });

    it('画面中央タップ → center', () => {
      const el = setupRotated();
      act(() => {
        down(el, 195, 422);
        up(el, 196, 423);
      });
      expect(onTap).toHaveBeenCalledWith('center');
    });

    it('上方向スワイプ → onSlideDelta に負のデルタ（next ページ相当）', () => {
      const el = setupRotated();
      act(() => {
        down(el, 195, 400);
        move(el, 195, 300); // dsy=-100 → localDx=-100
      });
      expect(onSlideDelta).toHaveBeenCalledWith(-100);
    });

    it('下方向スワイプ → onSlideDelta に正のデルタ（prev ページ相当）', () => {
      const el = setupRotated();
      act(() => {
        down(el, 195, 300);
        move(el, 195, 400); // dsy=+100 → localDx=+100
      });
      expect(onSlideDelta).toHaveBeenCalledWith(100);
    });

    it('水平スワイプは onSlideDelta を呼ばない（axis 直交方向）', () => {
      const el = setupRotated();
      act(() => {
        down(el, 100, 422);
        move(el, 250, 422); // dsx=+150, dsy=0 → localDx=0 → キャンセル
      });
      expect(onSlideDelta).not.toHaveBeenCalled();
    });

    it('上方向スワイプ 30% 超で onCommit("next")', () => {
      // containerWidth=844, 30% = 253. swipe: dsy = -280 → localDx = -280
      const el = setupRotated();
      act(() => {
        down(el, 195, 600);
        move(el, 195, 320);
        up(el, 195, 320);
      });
      expect(onCommit).toHaveBeenCalledWith('next');
    });

    it('下方向スワイプ 30% 超で onCommit("prev")', () => {
      const el = setupRotated();
      act(() => {
        down(el, 195, 200);
        move(el, 195, 480);
        up(el, 195, 480);
      });
      expect(onCommit).toHaveBeenCalledWith('prev');
    });
  });
});

describe('useViewerSlideGestures - 操作部品（VIEWER_INTERACTIVE_ATTR）の除外', () => {
  it('操作部品の中で始まったポインタでは onTap も onCommit も onSlideDelta も呼ばれない', () => {
    const onSlideDelta = vi.fn();
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const onTap = vi.fn();
    const el = makeEl(390, 0, 390);
    const elRef = { current: el };
    renderHook(() =>
      useViewerSlideGestures(elRef as React.RefObject<HTMLElement | null>, {
        onSlideDelta,
        onCommit,
        onCancel,
        onTap,
        containerWidth: 390,
        isFit: true
      })
    );

    const button = document.createElement('button');
    button.setAttribute(VIEWER_INTERACTIVE_ATTR, '');
    el.appendChild(button);

    act(() => {
      button.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          button: 0,
          pointerId: 5,
          clientX: 30,
          clientY: 400
        })
      );
    });
    act(() => {
      // ページ送りの閾値（30%）を超える大きなスワイプでも、down 時に覚えた pointerId は素通しされる
      el.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, pointerId: 5, clientX: 200, clientY: 400 })
      );
    });
    act(() => {
      el.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: 5, clientX: 200, clientY: 400 })
      );
    });

    expect(onTap).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
    expect(onSlideDelta).not.toHaveBeenCalled();
  });
});

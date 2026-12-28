import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useBottomSheetDrag, shouldDismiss, CLOSE_ANIM_MS } from './useBottomSheetDrag';

type PE = React.PointerEvent<HTMLElement>;
const target = { setPointerCapture: () => {}, releasePointerCapture: () => {} };
const evt = (clientY: number, pointerId = 1) =>
  ({ clientY, pointerId, currentTarget: target }) as unknown as PE;

describe('shouldDismiss', () => {
  const H = 800; // 25% = 200px

  it('距離が小さく低速なら閉じない', () => {
    expect(shouldDismiss(50, H, 0.1)).toBe(false);
  });

  it('距離が高さの25%を超えれば閉じる', () => {
    expect(shouldDismiss(250, H, 0)).toBe(true);
  });

  it('短距離でも下向き速度が速ければ閉じる（flick）', () => {
    expect(shouldDismiss(30, H, 1.2)).toBe(true);
  });

  it('上方向（距離0以下）なら閉じない', () => {
    expect(shouldDismiss(0, H, 5)).toBe(false);
    expect(shouldDismiss(-100, H, 5)).toBe(false);
  });
});

describe('useBottomSheetDrag', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('初期状態は dragY=0 / dragging=false / closing=false', () => {
    const { result } = renderHook(() => useBottomSheetDrag(true, vi.fn()));
    expect(result.current.dragY).toBe(0);
    expect(result.current.dragging).toBe(false);
    expect(result.current.closing).toBe(false);
  });

  it('大きく下方向にドラッグして離すと、アニメ後に onClose を呼ぶ', () => {
    const onClose = vi.fn();
    const { result } = renderHook(() => useBottomSheetDrag(true, onClose));
    const h = result.current.grabHandlers;

    act(() => h.onPointerDown(evt(0)));
    expect(result.current.dragging).toBe(true);
    act(() => h.onPointerMove(evt(400)));
    expect(result.current.dragY).toBe(400);
    act(() => h.onPointerUp());

    expect(result.current.closing).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('わずかなドラッグはスナップバックし onClose を呼ばない', () => {
    const onClose = vi.fn();
    const { result } = renderHook(() => useBottomSheetDrag(true, onClose));
    const h = result.current.grabHandlers;

    act(() => h.onPointerDown(evt(0)));
    act(() => h.onPointerMove(evt(20)));
    act(() => h.onPointerUp());

    expect(result.current.dragY).toBe(0);
    expect(result.current.dragging).toBe(false);
    act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('requestClose() でアニメ後に onClose を呼ぶ', () => {
    const onClose = vi.fn();
    const { result } = renderHook(() => useBottomSheetDrag(true, onClose));
    act(() => result.current.requestClose());
    expect(result.current.closing).toBe(true);
    act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

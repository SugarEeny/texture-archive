import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MIN_LOOP_SEC } from '../../utils/loopRange';
import { useLoopDetailDraft } from './useLoopDetailDraft';

const initial = { a: 10, b: 20 };

describe('useLoopDetailDraft（音声）', () => {
  it('刻みの既定は 0.1 で、切り替えられる', () => {
    const { result } = renderHook(() => useLoopDetailDraft({ initial, duration: 100 }));
    expect(result.current.step).toBe(0.1);
    act(() => result.current.setStep(1));
    expect(result.current.step).toBe(1);
  });

  it('nudge は選んだ刻みで動く', () => {
    const { result } = renderHook(() => useLoopDetailDraft({ initial, duration: 100 }));
    act(() => result.current.nudge('a', 1));
    expect(result.current.draft.a).toBe(10.1);
    act(() => result.current.setStep(0.01));
    act(() => result.current.nudge('b', -1));
    expect(result.current.draft.b).toBe(19.99);
  });

  it('最小間隔を割らず、A と B は入れ替わらない', () => {
    const { result } = renderHook(() =>
      useLoopDetailDraft({ initial: { a: 10, b: 10.3 }, duration: 100 })
    );
    act(() => result.current.setStep(1));
    act(() => result.current.nudge('a', 1));
    expect(result.current.draft.a).toBeCloseTo(10.3 - MIN_LOOP_SEC);
    expect(result.current.draft.b).toBe(10.3);
  });

  it('dirty は初期値との差で決まり、reset で戻る', () => {
    const { result } = renderHook(() => useLoopDetailDraft({ initial, duration: 100 }));
    expect(result.current.dirty).toBe(false);
    act(() => result.current.setEdge('a', 12));
    expect(result.current.dirty).toBe(true);
    act(() => result.current.setEdge('a', 10));
    expect(result.current.dirty).toBe(false);
    act(() => result.current.nudge('b', 1));
    act(() => result.current.reset());
    expect(result.current.draft).toEqual(initial);
    expect(result.current.dirty).toBe(false);
  });
});

describe('useLoopDetailDraft（動画）', () => {
  it('nudge は 1 コマずつ動き、setEdge はコマ頭へ吸着する', () => {
    const { result } = renderHook(() =>
      useLoopDetailDraft({ initial: { a: 1, b: 5 }, duration: 100, fps: 30 })
    );
    act(() => result.current.nudge('a', 1));
    expect(result.current.draft.a).toBe(1.033);
    act(() => result.current.nudge('a', -1));
    expect(result.current.draft.a).toBe(1);
    act(() => result.current.setEdge('b', 5.02));
    expect(result.current.draft.b).toBe(5);
  });

  it('コマの途中から戻すと含むコマの頭へ動く', () => {
    const { result } = renderHook(() =>
      useLoopDetailDraft({ initial: { a: 1.02, b: 5 }, duration: 100, fps: 30 })
    );
    act(() => result.current.nudge('a', -1));
    expect(result.current.draft.a).toBe(1);
  });
});

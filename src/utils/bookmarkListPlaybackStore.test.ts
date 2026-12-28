import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  endPlayback,
  nextStep,
  prevStep,
  resetBookmarkListPlaybackForTest,
  startPlayback,
  useBookmarkListPlayback
} from './bookmarkListPlaybackStore';
import type { PlaybackStep } from './bookmarkListPlayback';

const mk = (id: number): PlaybackStep => ({
  bookmarkId: id,
  contentId: id,
  kind: 'audio',
  marker: 'point',
  fileIndex: 0,
  startMs: 0,
  endMs: null,
  url: `/c/${id}`,
  title: `t${id}`,
  positionLabel: ''
});
const base = { listId: 1, listName: 'L', filter: 'all' as const, steps: [mk(1), mk(2), mk(3)] };

describe('bookmarkListPlaybackStore', () => {
  beforeEach(() => resetBookmarkListPlaybackForTest());

  it('steps が空なら始まらず null', () => {
    expect(startPlayback({ ...base, steps: [] })).toBeNull();
    const { result } = renderHook(() => useBookmarkListPlayback());
    expect(result.current).toBeNull();
  });

  it('開始 → 次 → 前 を購読側へ反映し、遷移先を返す', () => {
    const { result } = renderHook(() => useBookmarkListPlayback());
    act(() => expect(startPlayback(base)?.bookmarkId).toBe(1));
    expect(result.current?.index).toBe(0);
    act(() => expect(nextStep()?.bookmarkId).toBe(2));
    expect(result.current?.index).toBe(1);
    act(() => expect(prevStep()?.bookmarkId).toBe(1));
    act(() => expect(prevStep()?.bookmarkId).toBe(1));
    expect(result.current?.index).toBe(0);
  });

  it('index を指定して始められる', () => {
    expect(startPlayback({ ...base, index: 2 })?.bookmarkId).toBe(3);
  });

  it('最後で next すると終了して null', () => {
    const { result } = renderHook(() => useBookmarkListPlayback());
    act(() => void startPlayback({ ...base, index: 2 }));
    act(() => expect(nextStep()).toBeNull());
    expect(result.current).toBeNull();
  });

  it('endPlayback で消える', () => {
    const { result } = renderHook(() => useBookmarkListPlayback());
    act(() => void startPlayback(base));
    act(() => endPlayback());
    expect(result.current).toBeNull();
  });
});

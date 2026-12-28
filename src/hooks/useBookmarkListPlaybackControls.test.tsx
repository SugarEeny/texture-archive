import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useBookmarkListPlaybackControls } from './useBookmarkListPlaybackControls';
import {
  resetBookmarkListPlaybackForTest,
  useBookmarkListPlayback
} from '../utils/bookmarkListPlaybackStore';
import type { PlaybackStep } from '../utils/bookmarkListPlayback';

const navigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));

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
const args = { listId: 1, listName: 'L', filter: 'all' as const, steps: [mk(1), mk(2)] };

function setup() {
  return renderHook(() => ({
    c: useBookmarkListPlaybackControls(),
    state: useBookmarkListPlayback()
  }));
}

describe('useBookmarkListPlaybackControls', () => {
  beforeEach(() => {
    resetBookmarkListPlaybackForTest();
    navigate.mockClear();
  });

  it('start は履歴を積んで最初の URL へ', () => {
    const { result } = setup();
    act(() => result.current.c.start(args));
    expect(navigate).toHaveBeenCalledWith('/c/1');
  });

  it('steps が空なら遷移しない', () => {
    const { result } = setup();
    act(() => result.current.c.start({ ...args, steps: [] }));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('next / prev は replace で移る', () => {
    const { result } = setup();
    act(() => result.current.c.start(args));
    act(() => result.current.c.next());
    expect(navigate).toHaveBeenLastCalledWith('/c/2', { replace: true });
    act(() => result.current.c.prev());
    expect(navigate).toHaveBeenLastCalledWith('/c/1', { replace: true });
  });

  it('最後を越えた next は終了して遷移しない', () => {
    const { result } = setup();
    act(() => result.current.c.start({ ...args, index: 1 }));
    navigate.mockClear();
    act(() => result.current.c.next());
    expect(navigate).not.toHaveBeenCalled();
    expect(result.current.state).toBeNull();
  });

  it('end で終了する', () => {
    const { result } = setup();
    act(() => result.current.c.start(args));
    act(() => result.current.c.end());
    expect(result.current.state).toBeNull();
  });
});

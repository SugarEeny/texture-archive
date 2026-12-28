import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useContentsHeaderView } from './useContentsHeaderView';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioQueueItem
} from '../test-utils/mockAudioQueue';
import {
  MockPersistentVideoProvider,
  createMockPersistentVideoValue,
  createMockVideoSession,
  createMockPip
} from '../test-utils/mockPersistentVideo';
import type { AudioQueueContextValue } from '../contexts/PersistentAudioContext';
import type { PersistentVideoContextValue } from '../contexts/PersistentVideoContext';

const activeQueue = () =>
  createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)], currentIndex: 0 });

const activePipVideo = () =>
  createMockPersistentVideoValue({
    session: createMockVideoSession(),
    pip: createMockPip({ active: true })
  });

/** rerender の間に再生状態・allowLocation を差し替えられるよう外から持つ */
function setup(
  initial: { queue?: AudioQueueContextValue; video?: PersistentVideoContextValue },
  allowLocation = true
) {
  const state = { ...initial, allowLocation };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MockPersistentVideoProvider value={state.video}>
      <MockAudioProviders queue={state.queue}>{children}</MockAudioProviders>
    </MockPersistentVideoProvider>
  );
  const hook = renderHook(() => useContentsHeaderView({ allowLocation: state.allowLocation }), {
    wrapper
  });
  return { ...hook, state };
}

/** cycle を n 回押し、各回の view を返す */
function cycleViews(result: { current: ReturnType<typeof useContentsHeaderView> }, n: number) {
  const seen: string[] = [result.current.view];
  for (let i = 0; i < n; i++) {
    act(() => result.current.cycle());
    seen.push(result.current.view);
  }
  return seen;
}

describe('useContentsHeaderView', () => {
  it('非再生 + allowLocation: 検索欄、次はパンくず', () => {
    const { result } = setup({});
    expect(result.current.view).toBe('search');
    expect(result.current.next).toBe('location');
  });

  it('非再生 + PC（allowLocation なし）: 次が無い', () => {
    const { result } = setup({}, false);
    expect(result.current.view).toBe('search');
    expect(result.current.next).toBeNull();
  });

  it('非再生 SP: 検索 → パンくず → 検索', () => {
    const { result } = setup({});
    expect(cycleViews(result, 2)).toEqual(['search', 'location', 'search']);
  });

  it('再生中 SP: ミニ → 検索 → パンくず → ミニ', () => {
    const { result } = setup({ queue: activeQueue() });
    expect(result.current.next).toBe('search');
    expect(cycleViews(result, 3)).toEqual(['mini', 'search', 'location', 'mini']);
  });

  it('再生中 PC: 検索 ⇄ ミニ', () => {
    const { result } = setup({ queue: activeQueue() }, false);
    expect(cycleViews(result, 2)).toEqual(['mini', 'search', 'mini']);
  });

  it('PiP 中は検索欄が既定、次はパンくず', () => {
    const { result } = setup({ video: activePipVideo() });
    expect(result.current.view).toBe('search');
    expect(result.current.next).toBe('location');
  });

  it('再生対象（mode）が変わると手動の選択を捨てて既定に戻す', () => {
    const { result, rerender, state } = setup({ queue: activeQueue() });
    act(() => result.current.cycle());
    expect(result.current.view).toBe('search');

    state.queue = undefined;
    state.video = activePipVideo();
    rerender();
    state.video = undefined;
    state.queue = activeQueue();
    rerender();

    expect(result.current.view).toBe('mini');
  });

  it('mini を選んだ後に再生が終わると検索欄へ落ちる', () => {
    const { result, rerender, state } = setup({ video: activePipVideo() });
    act(() => result.current.cycle());
    act(() => result.current.cycle());
    expect(result.current.view).toBe('mini');

    state.video = undefined;
    rerender();

    expect(result.current.view).toBe('search');
    expect(result.current.next).toBe('location');
  });

  it('パンくず表示中に allowLocation が false になると既定へ落ちる', () => {
    const { result, rerender, state } = setup({});
    act(() => result.current.cycle());
    expect(result.current.view).toBe('location');

    state.allowLocation = false;
    rerender();

    expect(result.current.view).toBe('search');
    expect(result.current.next).toBeNull();
  });

  it('cyclePrev は cycle の逆順に回る（再生中 SP: ミニ → パンくず → 検索 → ミニ）', () => {
    const { result } = setup({ queue: activeQueue() });
    const seen: string[] = [result.current.view];
    for (let i = 0; i < 3; i++) {
      act(() => result.current.cyclePrev());
      seen.push(result.current.view);
    }
    expect(seen).toEqual(['mini', 'location', 'search', 'mini']);
  });

  it('表示が 2 つなら cyclePrev も相手へ移る', () => {
    const { result } = setup({});
    act(() => result.current.cyclePrev());
    expect(result.current.view).toBe('location');
    act(() => result.current.cyclePrev());
    expect(result.current.view).toBe('search');
  });

  it('出せる表示が 1 つなら cyclePrev は何もしない', () => {
    const { result } = setup({}, false);
    act(() => result.current.cyclePrev());
    expect(result.current.view).toBe('search');
  });
});

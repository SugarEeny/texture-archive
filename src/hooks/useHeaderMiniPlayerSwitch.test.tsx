import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useHeaderMiniPlayerSwitch } from './useHeaderMiniPlayerSwitch';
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

/** rerender の間に再生状態を差し替えられるよう、プロバイダの値を外から持つ */
function setup(initial: { queue?: AudioQueueContextValue; video?: PersistentVideoContextValue }) {
  const players = { ...initial };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MockPersistentVideoProvider value={players.video}>
      <MockAudioProviders queue={players.queue}>{children}</MockAudioProviders>
    </MockPersistentVideoProvider>
  );
  const hook = renderHook(() => useHeaderMiniPlayerSwitch(), { wrapper });
  return { ...hook, players };
}

describe('useHeaderMiniPlayerSwitch', () => {
  it('何も再生していなければ mode は null でミニプレイヤーを出さない', () => {
    const { result } = setup({});
    expect(result.current.mode).toBeNull();
    expect(result.current.showMini).toBe(false);
  });

  it('音声の再生中は既定でミニプレイヤーを出す', () => {
    const { result } = setup({ queue: activeQueue() });
    expect(result.current.mode).toBe('audio');
    expect(result.current.showMini).toBe(true);
  });

  it('動画の PiP 中は別窓に操作子があるので既定ではミニプレイヤーを出さない', () => {
    const { result } = setup({ video: activePipVideo() });
    expect(result.current.mode).toBe('video');
    expect(result.current.showMini).toBe(false);
  });

  it('toggle で表示を反転する', () => {
    const { result } = setup({ queue: activeQueue() });
    act(() => result.current.toggle());
    expect(result.current.showMini).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.showMini).toBe(true);
  });

  it('再生対象（mode）が変わると手動の切り替えを捨てて既定に戻す', () => {
    // 前回「隠す」を選んだ状態が、別の再生を始めた時まで残らないようにする
    const { result, rerender, players } = setup({ queue: activeQueue() });
    act(() => result.current.toggle());
    expect(result.current.showMini).toBe(false);

    players.queue = undefined;
    players.video = activePipVideo();
    rerender();
    players.video = undefined;
    players.queue = activeQueue();
    rerender();

    expect(result.current.mode).toBe('audio');
    expect(result.current.showMini).toBe(true);
  });
});

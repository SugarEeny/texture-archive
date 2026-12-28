import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  MockPersistentVideoProvider,
  createMockPersistentVideoValue
} from '../test-utils/mockPersistentVideo';
import { renderHook, act } from '@testing-library/react';
import type { ReactNode, RefObject } from 'react';
import { useOverlayPauseLink, PAUSE_GRACE_MS } from './useOverlayPauseLink';
import { resetOverlayPauseLinkForTest, useOverlayPauseLinkSetting } from './overlayPauseLinkStore';
import { MockAudioProviders, createMockAudioQueueValue } from '../test-utils/mockAudioQueue';

function setPaused(el: HTMLMediaElement, paused: boolean) {
  Object.defineProperty(el, 'paused', { value: paused, configurable: true });
}
/** メイン / 層の要素が pause / play したことにする */
function firePause(el: HTMLMediaElement) {
  setPaused(el, true);
  act(() => {
    el.dispatchEvent(new Event('pause'));
  });
}
function firePlay(el: HTMLMediaElement) {
  setPaused(el, false);
  act(() => {
    el.dispatchEvent(new Event('play'));
  });
}

function setup(enabled = true, videoMain?: HTMLVideoElement) {
  localStorage.setItem('ta:overlay:pauseLink', String(enabled));
  resetOverlayPauseLinkForTest();
  const main = document.createElement('audio');
  setPaused(main, !!videoMain); // 動画メインの間、音声の要素は遊んでいる
  const layerA = document.createElement('audio');
  const layerB = document.createElement('audio');
  setPaused(layerA, false);
  setPaused(layerB, false);
  // pause() / play() は paused を実際に動かす
  for (const el of [layerA, layerB]) {
    el.pause = vi.fn(() => setPaused(el, true));
    el.play = vi.fn(() => {
      setPaused(el, false);
      return Promise.resolve();
    });
  }
  const refs = new Map<string, RefObject<HTMLMediaElement | null>>([
    ['a', { current: layerA }],
    ['b', { current: layerB }]
  ]);
  const elementRefs = { current: refs };
  const queue = createMockAudioQueueValue({ audioRef: { current: main } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MockPersistentVideoProvider
      value={createMockPersistentVideoValue({ videoRef: { current: videoMain ?? null } })}
    >
      <MockAudioProviders queue={queue}>{children}</MockAudioProviders>
    </MockPersistentVideoProvider>
  );
  const hook = renderHook(
    () => {
      useOverlayPauseLink(elementRefs);
      return useOverlayPauseLinkSetting();
    },
    { wrapper }
  );
  return { main, layerA, layerB, hook };
}

const grace = () => act(() => void vi.advanceTimersByTime(PAUSE_GRACE_MS + 1));

describe('useOverlayPauseLink', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it('メインが止まり猶予が過ぎると、鳴っている層だけ pause する', () => {
    const { main, layerA, layerB } = setup();
    setPaused(layerB, true); // ユーザーが自分で止めていた層
    firePause(main);
    expect(layerA.pause).not.toHaveBeenCalled();
    grace();
    expect(layerA.pause).toHaveBeenCalledTimes(1);
    expect(layerB.pause).not.toHaveBeenCalled();
  });

  it('メインが再開すると、連動で止めた層だけ play する', () => {
    const { main, layerA, layerB } = setup();
    setPaused(layerB, true);
    firePause(main);
    grace();
    firePlay(main);
    expect(layerA.play).toHaveBeenCalledTimes(1);
    expect(layerB.play).not.toHaveBeenCalled();
    // 記憶は空になる: 次の再開では触らない
    firePause(main);
    setPaused(layerA, true);
    grace();
    firePlay(main);
    expect(layerA.play).toHaveBeenCalledTimes(1);
  });

  it('猶予内に play が来たら（曲送り）何もしない', () => {
    const { main, layerA } = setup();
    firePause(main);
    act(() => void vi.advanceTimersByTime(100));
    firePlay(main);
    grace();
    expect(layerA.pause).not.toHaveBeenCalled();
    expect(layerA.play).not.toHaveBeenCalled();
  });

  it('ended でも止める', () => {
    const { main, layerA } = setup();
    setPaused(main, true);
    act(() => {
      main.dispatchEvent(new Event('ended'));
    });
    grace();
    expect(layerA.pause).toHaveBeenCalledTimes(1);
  });

  it('連動で止めた後に手動で再生した層は、メイン再開で触らない', () => {
    const { main, layerA } = setup();
    firePause(main);
    grace();
    firePlay(layerA); // ユーザーが自分で再生
    vi.mocked(layerA.play).mockClear();
    firePlay(main);
    expect(layerA.play).not.toHaveBeenCalled();
  });

  it('OFF なら何もしない', () => {
    const { main, layerA } = setup(false);
    firePause(main);
    grace();
    expect(layerA.pause).not.toHaveBeenCalled();
  });

  it('止めた後に OFF にしても何もせず、記憶は捨てる', () => {
    const { main, layerA, hook } = setup();
    firePause(main);
    grace();
    act(() => hook.result.current.setPauseLinkEnabled(false));
    firePlay(main);
    expect(layerA.play).not.toHaveBeenCalled();
  });

  it('メインが動画のときも効く', () => {
    const video = document.createElement('video');
    setPaused(video, false);
    const { layerA } = setup(true, video);
    firePause(video);
    grace();
    expect(layerA.pause).toHaveBeenCalledTimes(1);
    firePlay(video);
    expect(layerA.play).toHaveBeenCalledTimes(1);
  });
});

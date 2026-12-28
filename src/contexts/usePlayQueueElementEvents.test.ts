import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { RefObject } from 'react';
import { usePlayQueueElementEvents } from './usePlayQueueElementEvents';
import { resetQueueAdvanceHoldForTest, setQueueAdvanceHold } from './queueAdvanceHold';
import type { AudioQueueItem } from '../utils/audioQueue';
import type { QueueState } from './useAudioQueueOps';

vi.mock('../services/api', () => ({
  api: { putVideoProgress: vi.fn().mockResolvedValue(undefined) }
}));
vi.mock('../hooks/useContentsCache', () => ({ invalidateCache: vi.fn() }));
const mockSuppressed = vi.hoisted(() => vi.fn(() => false));
vi.mock('../utils/bookmarkListProgressSuppression', () => ({
  isProgressWriteSuppressed: mockSuppressed
}));
const { api } = await import('../services/api');

const ref = <T>(current: T): RefObject<T> => ({ current });

function setup(repeatMode: 'none' | 'one' | 'all' = 'none') {
  const audio = document.createElement('audio');
  const play = vi.spyOn(audio, 'play').mockResolvedValue(undefined);
  const setQs = vi.fn();
  const item = {
    contentId: 5,
    fileIndex: 0,
    kind: 'audio',
    durationMs: 1000
  } as unknown as AudioQueueItem;
  renderHook(() =>
    usePlayQueueElementEvents({
      audioElRef: ref<HTMLAudioElement | null>(audio),
      videoElRef: ref<HTMLVideoElement | null>(null),
      videoQueueDrivenRef: ref(false),
      pathnameRef: ref('/'),
      videoError: null,
      currentItemRef: ref<AudioQueueItem | null>(item),
      qsRef: ref({ queue: [item], currentIndex: 0 } as unknown as QueueState),
      shouldPlayRef: ref(false),
      failCountRef: ref(0),
      setQs,
      setStartOpts: vi.fn(),
      setTrackError: vi.fn(),
      dropContents: vi.fn(),
      repeatMode
    })
  );
  return { audio, play, setQs };
}

describe('usePlayQueueElementEvents の ended', () => {
  beforeEach(() => {
    resetQueueAdvanceHoldForTest();
    mockSuppressed.mockReturnValue(false);
    vi.mocked(api.putVideoProgress).mockClear();
  });

  it('門が開いていればキューを前進させる', () => {
    const { audio, setQs } = setup();
    audio.dispatchEvent(new Event('ended'));
    expect(setQs).toHaveBeenCalled();
  });

  it('門が閉じていれば進捗は保存するが前進しない', () => {
    setQueueAdvanceHold(true);
    const { audio, setQs } = setup();
    audio.dispatchEvent(new Event('ended'));
    expect(api.putVideoProgress).toHaveBeenCalled();
    expect(setQs).not.toHaveBeenCalled();
  });

  it('門が閉じていれば 1 曲リピートの頭出しもしない', () => {
    setQueueAdvanceHold(true);
    const { audio, play } = setup('one');
    audio.dispatchEvent(new Event('ended'));
    expect(play).not.toHaveBeenCalled();
  });

  it('連続再生で位置を残さない設定のときは進捗を保存しないが、キューは前進する', () => {
    mockSuppressed.mockReturnValue(true);
    const { audio, setQs } = setup();
    audio.dispatchEvent(new Event('ended'));
    expect(api.putVideoProgress).not.toHaveBeenCalled();
    expect(setQs).toHaveBeenCalled();
  });
});

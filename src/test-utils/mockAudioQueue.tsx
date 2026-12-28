import { vi } from 'vitest';
import type { ReactNode } from 'react';
import {
  AudioQueueContext,
  AudioPlayerContext,
  type AudioQueueContextValue,
  type AudioPlayerContextValue
} from '../contexts/PersistentAudioContext';
import type { VideoController } from '../hooks/viewer/useVideoController';
import type { AudioQueueItem } from '../utils/audioQueue';

export function createMockAudioQueueItem(
  contentId: number,
  fileIndex: number,
  overrides: Partial<AudioQueueItem> = {}
): AudioQueueItem {
  return {
    contentId,
    fileIndex,
    kind: 'audio',
    fileName: `${contentId}-${fileIndex}.mp3`,
    durationMs: 60000,
    contentTitle: `作品${contentId}`,
    thumbnailUrl: `/thumb/${contentId}.jpg`,
    ...overrides
  };
}

export function createMockController(overrides: Partial<VideoController> = {}): VideoController {
  return {
    playing: false,
    currentTime: 0,
    duration: 0,
    muted: false,
    volume: 1,
    rate: 1,
    buffering: false,
    seeking: false,
    intendPlay: false,
    togglePlay: vi.fn(),
    seek: vi.fn(),
    seekBy: vi.fn(),
    toggleMute: vi.fn(),
    setVolume: vi.fn(),
    setRate: vi.fn(),
    ...overrides
  };
}

export function createMockAudioQueueValue(
  overrides: Partial<AudioQueueContextValue> = {}
): AudioQueueContextValue {
  const queue = overrides.queue ?? [];
  const currentIndex = overrides.currentIndex ?? (queue.length > 0 ? 0 : -1);
  return {
    audioRef: { current: null },
    queue,
    currentIndex,
    currentItem: currentIndex >= 0 ? (queue[currentIndex] ?? null) : null,
    currentDevice: (currentIndex >= 0 ? (queue[currentIndex]?.kind ?? null) : null) as
      | 'audio'
      | 'video'
      | null,
    playContent: vi.fn(),
    playQueue: vi.fn(),
    enqueueContent: vi.fn(),
    playAt: vi.fn(),
    next: vi.fn(),
    prev: vi.fn(),
    removeAt: vi.fn(),
    reorder: vi.fn(),
    clearQueue: vi.fn(),
    repeatMode: 'none',
    cycleRepeatMode: vi.fn(),
    setRepeatMode: vi.fn(),
    ...overrides
  };
}

export function createMockAudioPlayerValue(
  overrides: Partial<AudioPlayerContextValue> = {}
): AudioPlayerContextValue {
  return {
    audioRef: { current: null },
    c: createMockController(),
    trackError: null,
    ...overrides
  };
}

/** テスト用: PersistentAudioProvider を実体化せずにキュー/プレイヤー Context を供給する */
export function MockAudioProviders({
  children,
  queue,
  player
}: {
  children: ReactNode;
  queue?: AudioQueueContextValue;
  player?: AudioPlayerContextValue;
}) {
  return (
    <AudioQueueContext.Provider value={queue ?? createMockAudioQueueValue()}>
      <AudioPlayerContext.Provider value={player ?? createMockAudioPlayerValue()}>
        {children}
      </AudioPlayerContext.Provider>
    </AudioQueueContext.Provider>
  );
}

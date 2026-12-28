import { vi } from 'vitest';
import type { ReactNode } from 'react';
import {
  VideoSessionContext,
  VideoPlayerContext,
  type PersistentVideoContextValue,
  type VideoSession
} from '../contexts/PersistentVideoContext';
import type { VideoPictureInPicture } from '../hooks/useVideoPictureInPicture';
import { createMockController } from './mockAudioQueue';

export function createMockVideoSession(overrides: Partial<VideoSession> = {}): VideoSession {
  return {
    contentId: 9,
    title: '動画作品',
    thumbnailUrl: '/thumb/9.jpg',
    fileCount: 1,
    fileIndex: 0,
    quality: 'original',
    skipResume: false,
    ...overrides
  };
}

export function createMockPip(
  overrides: Partial<VideoPictureInPicture> = {}
): VideoPictureInPicture {
  return {
    supported: true,
    active: false,
    pending: false,
    error: null,
    toggle: vi.fn().mockResolvedValue(undefined),
    exit: vi.fn().mockResolvedValue(undefined),
    dismissError: vi.fn(),
    ...overrides
  };
}

export function createMockPersistentVideoValue(
  overrides: Partial<PersistentVideoContextValue> = {}
): PersistentVideoContextValue {
  return {
    videoRef: { current: null },
    c: createMockController(),
    reloading: false,
    descriptor: null,
    error: null,
    session: null,
    openSession: vi.fn(),
    closeSession: vi.fn(),
    continueAsAudioOnly: vi.fn(),
    changeQuality: vi.fn(),
    changeAudioTrack: vi.fn(),
    mountInto: vi.fn(),
    returnHome: vi.fn(),
    pip: createMockPip(),
    activeLoop: null,
    enterLoop: vi.fn(),
    exitLoopTo: vi.fn(),
    abandonedLoops: new Set<string>(),
    loopIteration: 0,
    ...overrides
  };
}

/**
 * テスト用: PersistentVideoProvider を実体化せずに Context を供給する。
 * 結合値（PersistentVideoContextValue）を受け取り、実 Provider と同じ
 * 2 Context（VideoSessionContext / VideoPlayerContext）へ分割供給する。
 */
export function MockPersistentVideoProvider({
  children,
  value
}: {
  children: ReactNode;
  value?: PersistentVideoContextValue;
}) {
  const v = value ?? createMockPersistentVideoValue();
  // videoRef は両 Context に含まれる（ref は参照安定なので低頻度側にも置いている）
  const { c, loopIteration, ...sessionValue } = v;
  return (
    <VideoSessionContext.Provider value={sessionValue}>
      <VideoPlayerContext.Provider value={{ videoRef: v.videoRef, c, loopIteration }}>
        {children}
      </VideoPlayerContext.Provider>
    </VideoSessionContext.Provider>
  );
}

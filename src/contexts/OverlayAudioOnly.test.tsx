// @vitest-environment jsdom
/**
 * iOS では動画の層を映像なしの <audio> で鳴らす。
 * 動画の直配信の口を使い、再生記述子 API は呼ばず、ステージにも出さない。
 */
import type { ReactNode } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OverlayPlaybackProvider } from './OverlayPlaybackProvider';
import { useOverlayActions, useOverlayState } from './OverlayPlaybackContext';
import { AudioQueueContext } from './PersistentAudioContext';
import type { AudioQueueContextValue } from './PersistentAudioContext';
import { api } from '../services/api';
import { resetMediaVolumeSupportForTest } from '../utils/mediaVolumeSupport';
import type { AudioQueueItem } from '../utils/audioQueue';

vi.mock('../services/api', () => ({
  api: { getVideoPlayback: vi.fn(), putVideoProgress: vi.fn() }
}));

const queue = {
  currentItem: { contentId: 1, fileIndex: 0, kind: 'audio' } as AudioQueueItem,
  currentDevice: 'audio'
} as AudioQueueContextValue;

function setup() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AudioQueueContext.Provider value={queue}>
      <OverlayPlaybackProvider>{children}</OverlayPlaybackProvider>
    </AudioQueueContext.Provider>
  );
  return renderHook(() => ({ ...useOverlayState(), ...useOverlayActions() }), { wrapper });
}

const input = (kind: 'audio' | 'video', contentId: number) => ({
  kind,
  contentId,
  fileIndex: 1,
  title: `t${contentId}`,
  thumbnailUrl: null
});

describe('音だけの動画の層', () => {
  const volumeDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  let log: string[];
  const realCreate = document.createElement.bind(document);

  function iosLike(on: boolean) {
    if (on) {
      // iOS の判定は UA で行う（Safari 27 は volume を読み戻すので volume では判定できない）
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)'
      );
      Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
        configurable: true,
        get: () => 1,
        set: () => {}
      });
    } else if (volumeDesc) {
      Object.defineProperty(HTMLMediaElement.prototype, 'volume', volumeDesc);
    }
    resetMediaVolumeSupportForTest();
  }

  beforeEach(() => {
    log = [];
    vi.clearAllMocks();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = realCreate(tag);
      if (tag === 'audio' || tag === 'video') {
        let auto = false;
        Object.defineProperty(el, 'autoplay', {
          get: () => auto,
          set: (v: boolean) => {
            auto = v;
            log.push(`${tag}:autoplay`);
          }
        });
        let src = '';
        Object.defineProperty(el, 'src', {
          configurable: true,
          get: () => src,
          set: (v: string) => {
            src = v;
            log.push(`${tag}:src`);
          }
        });
      }
      return el;
    }) as typeof document.createElement);
  });

  afterEach(() => {
    iosLike(false);
    vi.restoreAllMocks();
  });

  it('動画の addLayer が <audio> を同期的に作り autoplay → video/file の URL の順で貼る', () => {
    iosLike(true);
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input('video', 2));
    });
    expect(log).toEqual(['audio:autoplay', 'audio:src']);
    const layer = hook.result.current.layers[0];
    expect(layer.audioOnly).toBe(true);
    const el = hook.result.current.getLayerElementRef(layer.id).current as HTMLAudioElement;
    expect(el.tagName).toBe('AUDIO');
    expect(el.src).toBe('/api/contents/2/video/file?fileIndex=1');
    expect(api.getVideoPlayback).not.toHaveBeenCalled();
  });

  it('ステージ化しない', () => {
    iosLike(true);
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input('video', 2));
    });
    expect(hook.result.current.stageLayerId).toBeNull();
    act(() => hook.result.current.setStage(hook.result.current.layers[0].id));
    expect(hook.result.current.stageLayerId).toBeNull();
  });

  it('error イベントで error 状態になり層は残る（動画は専用の文言）', () => {
    iosLike(true);
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input('video', 2));
    });
    const id = hook.result.current.layers[0].id;
    const el = hook.result.current.getLayerElementRef(id).current as HTMLAudioElement;
    act(() => {
      el.dispatchEvent(new Event('error'));
    });
    expect(hook.result.current.layerStatus[id]).toEqual({
      status: 'error',
      errorMessage: 'この形式の動画は音だけでも再生できません'
    });
    expect(hook.result.current.layers).toHaveLength(1);
  });

  it('音声の層の error も error 状態になる', () => {
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input('audio', 3));
    });
    const id = hook.result.current.layers[0].id;
    const el = hook.result.current.getLayerElementRef(id).current as HTMLAudioElement;
    act(() => {
      el.dispatchEvent(new Event('error'));
    });
    expect(hook.result.current.layerStatus[id]).toEqual({
      status: 'error',
      errorMessage: '再生できない形式です'
    });
  });

  it('volume を変えられる環境では従来どおり <video> の層になる', () => {
    iosLike(false);
    vi.mocked(api.getVideoPlayback).mockReturnValue(new Promise(() => {}));
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input('video', 2));
    });
    const layer = hook.result.current.layers[0];
    expect(layer.audioOnly).toBeUndefined();
    expect(hook.result.current.getLayerElementRef(layer.id).current?.tagName).toBe('VIDEO');
    expect(hook.result.current.stageLayerId).toBe(layer.id);
    expect(api.getVideoPlayback).toHaveBeenCalled();
  });
});

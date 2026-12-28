// @vitest-environment jsdom
/**
 * 重ねて再生の動画の層: 原画質の再生記述子で鳴らし、home host / ステージへ付け替える。
 * HLS の同時数上限・error イベント・解放（hls.destroy）を検証する。
 */
import type { ReactNode } from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OverlayPlaybackProvider } from './OverlayPlaybackProvider';
import { useOverlayActions, useOverlayState } from './OverlayPlaybackContext';
import { AudioQueueContext } from './PersistentAudioContext';
import type { AudioQueueContextValue } from './PersistentAudioContext';
import { VideoSessionContext } from './PersistentVideoContext';
import type { VideoSessionContextValue } from './PersistentVideoContext';
import { api } from '../services/api';
import type { VideoPlaybackDescriptor } from '../types/video';
import type { AudioQueueItem } from '../utils/audioQueue';

vi.mock('../services/api', () => ({
  api: { getVideoPlayback: vi.fn(), putVideoProgress: vi.fn() }
}));

const hlsInstances: { destroy: ReturnType<typeof vi.fn> }[] = [];
vi.mock('hls.js', () => {
  class FakeHls {
    static isSupported = () => true;
    static Events = { ERROR: 'hlsError' };
    static ErrorTypes = { NETWORK_ERROR: 'n', MEDIA_ERROR: 'm' };
    destroy = vi.fn();
    constructor() {
      hlsInstances.push(this);
    }
    on() {}
    loadSource() {}
    attachMedia() {}
  }
  return { default: FakeHls };
});

const mockPlayback = vi.mocked(api.getVideoPlayback);

function descriptor(mode: 'direct' | 'hls', url: string): VideoPlaybackDescriptor {
  return {
    mode,
    url,
    codec: null,
    height: null,
    durationMs: null,
    fps: null,
    qualities: [],
    audioTracks: [],
    audioTrack: null
  };
}

const mainItem = { contentId: 1, fileIndex: 0, kind: 'audio' } as AudioQueueItem;
const videoMainItem = { contentId: 1, fileIndex: 0, kind: 'video' } as AudioQueueItem;
const input = (contentId: number) => ({
  kind: 'video' as const,
  contentId,
  fileIndex: 0,
  title: `動画${contentId}`,
  thumbnailUrl: null
});

function setup(opts: { mainHls?: boolean } = {}) {
  const queue = {
    currentItem: opts.mainHls ? videoMainItem : mainItem,
    currentDevice: opts.mainHls ? 'video' : 'audio'
  } as AudioQueueContextValue;
  const video = opts.mainHls
    ? ({
        session: { contentId: 1, fileIndex: 0 },
        descriptor: descriptor('hls', '/main.m3u8'),
        pip: { active: false }
      } as unknown as VideoSessionContextValue)
    : null;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AudioQueueContext.Provider value={queue}>
      <VideoSessionContext.Provider value={video}>
        <OverlayPlaybackProvider>{children}</OverlayPlaybackProvider>
      </VideoSessionContext.Provider>
    </AudioQueueContext.Provider>
  );
  return renderHook(() => ({ ...useOverlayState(), ...useOverlayActions() }), { wrapper });
}

describe('動画の層', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hlsInstances.length = 0;
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('addLayer で原画質の再生記述子を取り、要素が home host に playsInline で挿される', async () => {
    mockPlayback.mockResolvedValue(descriptor('direct', '/v/2.mp4'));
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input(2));
    });
    const id = hook.result.current.layers[0].id;
    const el = hook.result.current.getLayerElementRef(id).current as HTMLVideoElement;
    expect(el.tagName).toBe('VIDEO');
    expect(el.playsInline).toBe(true);
    expect(el.parentElement?.getAttribute('aria-hidden')).toBe('true');
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalled();
    await waitFor(() => expect(el.getAttribute('src')).toBe('/v/2.mp4'));
    expect(mockPlayback).toHaveBeenCalledWith(2, expect.objectContaining({ quality: 'original' }));
    expect(el.autoplay).toBe(true);
  });

  it('mountStage で要素がステージへ移り、returnStage で home へ戻る', async () => {
    mockPlayback.mockResolvedValue(descriptor('direct', '/v/2.mp4'));
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input(2));
    });
    const id = hook.result.current.layers[0].id;
    const el = hook.result.current.getLayerElementRef(id).current as HTMLVideoElement;
    const home = el.parentElement;
    const stage = document.createElement('div');
    act(() => hook.result.current.mountStage(stage));
    expect(el.parentElement).toBe(stage);
    act(() => hook.result.current.returnStage());
    expect(el.parentElement).toBe(home);
  });

  it('setStage で付け替えると前の要素は home へ戻り新しい要素がステージへ', async () => {
    mockPlayback.mockResolvedValue(descriptor('direct', '/v/x.mp4'));
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input(2));
      hook.result.current.addLayer(input(3));
    });
    const [a, b] = hook.result.current.layers;
    const elA = hook.result.current.getLayerElementRef(a.id).current as HTMLVideoElement;
    const elB = hook.result.current.getLayerElementRef(b.id).current as HTMLVideoElement;
    const home = elA.parentElement;
    const stage = document.createElement('div');
    act(() => hook.result.current.mountStage(stage));
    expect(elA.parentElement).toBe(stage);
    act(() => hook.result.current.setStage(b.id));
    expect(elA.parentElement).toBe(home);
    expect(elB.parentElement).toBe(stage);
  });

  it('HLS の上限（メイン 1 + 層）を超える層は error になり src を貼らない', async () => {
    mockPlayback.mockImplementation(async (id: number) => descriptor('hls', `/hls/${id}.m3u8`));
    const hook = setup({ mainHls: true });
    act(() => {
      hook.result.current.addLayer({ ...input(2), contentId: 2 });
      hook.result.current.addLayer(input(3));
    });
    const [a, b] = hook.result.current.layers;
    await waitFor(() => expect(hook.result.current.layerStatus[b.id]?.status).toBe('error'));
    expect(hook.result.current.layerStatus[b.id]).toEqual({
      status: 'error',
      errorMessage: '変換が必要な動画は同時に 2 本まで'
    });
    const elB = hook.result.current.getLayerElementRef(b.id).current as HTMLVideoElement;
    expect(elB.hasAttribute('src')).toBe(false);
    await waitFor(() => expect(hlsInstances).toHaveLength(1));
    expect(hook.result.current.layerStatus[a.id]?.status).not.toBe('error');
    expect(hook.result.current.layers).toHaveLength(2);
  });

  it('error イベントで層は error になり残る', async () => {
    mockPlayback.mockResolvedValue(descriptor('direct', '/v/2.mp4'));
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input(2));
    });
    const id = hook.result.current.layers[0].id;
    const el = hook.result.current.getLayerElementRef(id).current as HTMLVideoElement;
    await waitFor(() => expect(el.getAttribute('src')).toBe('/v/2.mp4'));
    act(() => {
      el.dispatchEvent(new Event('error'));
    });
    await waitFor(() => expect(hook.result.current.layerStatus[id]?.status).toBe('error'));
    expect(hook.result.current.layers).toHaveLength(1);
  });

  it('remove で要素が外れ hls が destroy される', async () => {
    mockPlayback.mockResolvedValue(descriptor('hls', '/hls/2.m3u8'));
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input(2));
    });
    const id = hook.result.current.layers[0].id;
    const el = hook.result.current.getLayerElementRef(id).current as HTMLVideoElement;
    await waitFor(() => expect(hlsInstances).toHaveLength(1));
    act(() => hook.result.current.removeLayer(id));
    expect(el.isConnected).toBe(false);
    await waitFor(() => expect(hlsInstances[0].destroy).toHaveBeenCalled());
  });

  it('進捗 API を呼ばない', async () => {
    mockPlayback.mockResolvedValue(descriptor('direct', '/v/2.mp4'));
    const hook = setup();
    act(() => {
      hook.result.current.addLayer(input(2));
    });
    await waitFor(() => expect(mockPlayback).toHaveBeenCalled());
    expect(api.putVideoProgress).not.toHaveBeenCalled();
  });
});

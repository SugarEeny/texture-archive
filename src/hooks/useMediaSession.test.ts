import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useMediaSession, type MediaSessionSpec } from './useMediaSession';

class FakeMediaMetadata {
  title: string;
  artist: string;
  artwork: MediaImage[];
  constructor(init: { title?: string; artist?: string; artwork?: MediaImage[] }) {
    this.title = init.title ?? '';
    this.artist = init.artist ?? '';
    this.artwork = init.artwork ?? [];
  }
}

let mediaSession: {
  metadata: FakeMediaMetadata | null;
  playbackState: string;
  setActionHandler: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  mediaSession = { metadata: null, playbackState: 'none', setActionHandler: vi.fn() };
  Object.defineProperty(navigator, 'mediaSession', {
    value: mediaSession,
    configurable: true
  });
  vi.stubGlobal('MediaMetadata', FakeMediaMetadata);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function spec(over: Partial<MediaSessionSpec> = {}): MediaSessionSpec {
  return {
    key: '7:0',
    title: '01 朝のテーマ.mp3',
    artist: 'アルバムA',
    artworkUrl: '/thumb/7.jpg',
    elementRef: { current: document.createElement('audio') },
    onPrev: vi.fn(),
    onNext: vi.fn(),
    ...over
  };
}

describe('useMediaSession', () => {
  it('現在の再生対象のメタデータ（タイトル/アーティスト）を公開する', () => {
    renderHook(() => useMediaSession(spec()));
    expect(mediaSession.metadata).toMatchObject({
      title: '01 朝のテーマ.mp3',
      artist: 'アルバムA'
    });
  });

  // OS 側がサムネイルを取得できるよう、絶対 URL + sizes/type を明示した候補を渡す
  it('アートワークに絶対 URL と sizes/type を付けて公開する', () => {
    renderHook(() => useMediaSession(spec()));
    const artwork = mediaSession.metadata?.artwork ?? [];
    expect(artwork.length).toBeGreaterThan(0);
    expect(artwork[0].src).toMatch(/^https?:\/\/.+\/thumb\/7\.jpg$/);
    expect(artwork[0]).toMatchObject({ sizes: '512x512', type: 'image/webp' });
  });

  it('play/pause/previoustrack/nexttrack のハンドラを登録する', () => {
    renderHook(() => useMediaSession(spec()));
    const actions = mediaSession.setActionHandler.mock.calls
      .filter(([, h]) => h !== null)
      .map(([a]) => a);
    expect(actions).toEqual(
      expect.arrayContaining(['play', 'pause', 'previoustrack', 'nexttrack'])
    );
  });

  it('nexttrack ハンドラで onNext が呼ばれる', () => {
    const s = spec();
    renderHook(() => useMediaSession(s));
    const call = mediaSession.setActionHandler.mock.calls.find(([a]) => a === 'nexttrack')!;
    (call[1] as () => void)();
    expect(s.onNext).toHaveBeenCalled();
  });

  it('spec が null になったらメタデータをクリアする', () => {
    const { rerender } = renderHook((p: MediaSessionSpec | null) => useMediaSession(p), {
      initialProps: spec() as MediaSessionSpec | null
    });
    rerender(null);
    expect(mediaSession.metadata).toBeNull();
  });

  it('spec が null になったらアクションハンドラも解除する（PiP ウィンドウのボタンを返すため）', () => {
    const { rerender } = renderHook((p: MediaSessionSpec | null) => useMediaSession(p), {
      initialProps: spec() as MediaSessionSpec | null
    });
    mediaSession.setActionHandler.mockClear();
    rerender(null);
    for (const action of ['play', 'pause', 'previoustrack', 'nexttrack']) {
      expect(mediaSession.setActionHandler).toHaveBeenCalledWith(action, null);
    }
  });

  // 単一ファイルの動画などトラック送りが無い対象では OS 側にボタンを出さない
  it('onPrev/onNext が null なら previoustrack/nexttrack を登録しない', () => {
    renderHook(() => useMediaSession(spec({ onPrev: null, onNext: null })));
    expect(mediaSession.setActionHandler).toHaveBeenCalledWith('previoustrack', null);
    expect(mediaSession.setActionHandler).toHaveBeenCalledWith('nexttrack', null);
  });

  it('要素の再生/一時停止に合わせて playbackState を同期する', () => {
    const el = document.createElement('audio');
    renderHook(() => useMediaSession(spec({ elementRef: { current: el } })));
    expect(mediaSession.playbackState).toBe('paused');

    // jsdom の play() は未実装なので paused を直接立ててイベントだけ流す
    Object.defineProperty(el, 'paused', { value: false, configurable: true });
    el.dispatchEvent(new Event('play'));
    expect(mediaSession.playbackState).toBe('playing');

    Object.defineProperty(el, 'paused', { value: true, configurable: true });
    el.dispatchEvent(new Event('pause'));
    expect(mediaSession.playbackState).toBe('paused');
  });

  it('spec が null になったら playbackState を none に戻す', () => {
    const { rerender } = renderHook((p: MediaSessionSpec | null) => useMediaSession(p), {
      initialProps: spec() as MediaSessionSpec | null
    });
    rerender(null);
    expect(mediaSession.playbackState).toBe('none');
  });

  it('mediaSession 未対応環境では何もしない（throw しない）', () => {
    Object.defineProperty(navigator, 'mediaSession', { value: undefined, configurable: true });
    expect(() => renderHook(() => useMediaSession(spec()))).not.toThrow();
  });
});

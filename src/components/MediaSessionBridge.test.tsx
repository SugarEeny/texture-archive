import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MediaSessionBridge } from './MediaSessionBridge';
import {
  MockPersistentVideoProvider,
  createMockPersistentVideoValue,
  createMockVideoSession
} from '../test-utils/mockPersistentVideo';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioQueueItem
} from '../test-utils/mockAudioQueue';
import type { PersistentVideoContextValue } from '../contexts/PersistentVideoContext';
import type { AudioQueueContextValue } from '../contexts/PersistentAudioContext';

class FakeMediaMetadata {
  title: string;
  artist: string;
  album: string;
  artwork: MediaImage[];
  constructor(init: { title?: string; artist?: string; album?: string; artwork?: MediaImage[] }) {
    this.title = init.title ?? '';
    this.artist = init.artist ?? '';
    this.album = init.album ?? '';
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
  Object.defineProperty(navigator, 'mediaSession', { value: mediaSession, configurable: true });
  vi.stubGlobal('MediaMetadata', FakeMediaMetadata);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderBridge(opts: {
  video?: PersistentVideoContextValue;
  queue?: AudioQueueContextValue;
}) {
  const wrap = (children: ReactNode) => (
    <MockPersistentVideoProvider value={opts.video ?? createMockPersistentVideoValue()}>
      <MockAudioProviders queue={opts.queue ?? createMockAudioQueueValue()}>
        {children}
      </MockAudioProviders>
    </MockPersistentVideoProvider>
  );
  return render(wrap(<MediaSessionBridge />));
}

describe('MediaSessionBridge', () => {
  it('動画セッション中は動画のタイトルとサムネイルを公開する', () => {
    renderBridge({
      video: createMockPersistentVideoValue({
        session: createMockVideoSession({ title: '映画A', thumbnailUrl: '/thumb/9.jpg' })
      })
    });
    expect(mediaSession.metadata?.title).toBe('映画A');
    expect(mediaSession.metadata?.artwork[0].src).toMatch(/\/thumb\/9\.jpg$/);
  });

  it('動画セッションが無ければ音声キューの現在トラックを公開する', () => {
    renderBridge({
      queue: createMockAudioQueueValue({
        queue: [
          createMockAudioQueueItem(7, 0, {
            fileName: '01 朝のテーマ.mp3',
            contentTitle: 'アルバムA',
            thumbnailUrl: '/thumb/7.jpg'
          })
        ]
      })
    });
    // メタデータが無いので拡張子を除いたファイル名へフォールバックし、
    // アーティスト欄は作品名で埋める
    expect(mediaSession.metadata).toMatchObject({
      title: '01 朝のテーマ',
      artist: 'アルバムA',
      album: 'アルバムA'
    });
    expect(mediaSession.metadata?.artwork[0].src).toMatch(/\/thumb\/7\.jpg$/);
  });

  it('音声のタグがあれば曲名・アーティスト・アルバム名をそのまま公開する', () => {
    renderBridge({
      queue: createMockAudioQueueValue({
        queue: [
          createMockAudioQueueItem(7, 0, {
            fileName: '01_track.mp3',
            trackTitle: '朝のテーマ',
            trackArtist: '佐藤ひとし',
            albumName: 'ナイトフライト',
            contentTitle: 'アルバムA'
          })
        ]
      })
    });
    expect(mediaSession.metadata).toMatchObject({
      title: '朝のテーマ',
      artist: '佐藤ひとし',
      album: 'ナイトフライト'
    });
  });

  // 動画再生は音声を pause させる（PersistentAudioProvider の排他）ので、
  // キューが残っていても OS 表示は動画側が持つ
  it('動画セッションは音声キューより優先される', () => {
    renderBridge({
      video: createMockPersistentVideoValue({
        session: createMockVideoSession({ title: '映画A' })
      }),
      queue: createMockAudioQueueValue({
        queue: [createMockAudioQueueItem(7, 0, { fileName: '01 朝のテーマ.mp3' })]
      })
    });
    expect(mediaSession.metadata?.title).toBe('映画A');
  });

  // ハンドラが音声要素に残ると PiP ウィンドウの再生/一時停止が動画に効かなくなる
  it('動画セッション中の pause ハンドラは音声要素ではなく動画要素に効く', () => {
    const videoEl = document.createElement('video');
    const audioEl = document.createElement('audio');
    videoEl.pause = vi.fn();
    audioEl.pause = vi.fn();
    renderBridge({
      video: createMockPersistentVideoValue({
        session: createMockVideoSession(),
        videoRef: { current: videoEl }
      }),
      queue: createMockAudioQueueValue({
        audioRef: { current: audioEl },
        queue: [createMockAudioQueueItem(7, 0)]
      })
    });
    const call = mediaSession.setActionHandler.mock.calls.find(([a]) => a === 'pause')!;
    (call[1] as () => void)();
    expect(videoEl.pause).toHaveBeenCalled();
    expect(audioEl.pause).not.toHaveBeenCalled();
  });

  it('単一ファイルの動画ではトラック送りを登録しない', () => {
    renderBridge({
      video: createMockPersistentVideoValue({
        session: createMockVideoSession({ fileCount: 1, fileIndex: 0 })
      })
    });
    expect(mediaSession.setActionHandler).toHaveBeenCalledWith('previoustrack', null);
    expect(mediaSession.setActionHandler).toHaveBeenCalledWith('nexttrack', null);
  });

  it('複数ファイルの動画は nexttrack で次ファイルのセッションを開き直す', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ fileCount: 3, fileIndex: 1 })
    });
    renderBridge({ video });
    const call = mediaSession.setActionHandler.mock.calls.find(([a]) => a === 'nexttrack')!;
    (call[1] as () => void)();
    expect(video.openSession).toHaveBeenCalledWith(
      expect.objectContaining({ fileIndex: 2, startAtMs: undefined, skipResume: false })
    );
  });

  it('複数ファイルの動画でも先頭では previoustrack、末尾では nexttrack を登録しない', () => {
    renderBridge({
      video: createMockPersistentVideoValue({
        session: createMockVideoSession({ fileCount: 3, fileIndex: 0 })
      })
    });
    expect(mediaSession.setActionHandler).toHaveBeenCalledWith('previoustrack', null);
    expect(mediaSession.setActionHandler).not.toHaveBeenCalledWith('nexttrack', null);
  });

  /**
   * キュー駆動のセッションは次が音声でも畳まれない（装置の所有権を移すだけ）。
   * 「セッションがあるか」で決めると、音声が鳴っている間ずっと OS には
   * 前の動画のタイトルが出たままになる。
   */
  it('キュー駆動の動画セッションが残っていても音声が鳴っていれば音声を公開する', () => {
    renderBridge({
      video: createMockPersistentVideoValue({
        session: createMockVideoSession({ title: '映画A', queueDriven: true })
      }),
      queue: createMockAudioQueueValue({
        queue: [createMockAudioQueueItem(7, 0, { kind: 'audio', trackTitle: '曲B' })],
        currentIndex: 0
      })
    });
    expect(mediaSession.metadata?.title).toBe('曲B');
  });

  // キュー駆動でない（ビューアーで単発視聴中の）動画は従来どおり優先される
  it('キュー駆動でない動画セッションは音声キューより優先される', () => {
    renderBridge({
      video: createMockPersistentVideoValue({
        session: createMockVideoSession({ title: '映画A' })
      }),
      queue: createMockAudioQueueValue({
        queue: [createMockAudioQueueItem(7, 0, { kind: 'audio' })],
        currentIndex: 0
      })
    });
    expect(mediaSession.metadata?.title).toBe('映画A');
  });

  // 曲送りで列の次の作品へ進む（同じ作品のファイル送りではない）
  it('キュー駆動の動画では nexttrack がキューの前進になる', () => {
    const queue = createMockAudioQueueValue({
      queue: [
        createMockAudioQueueItem(5, 0, { kind: 'video' }),
        createMockAudioQueueItem(6, 0, { kind: 'video' })
      ],
      currentIndex: 0
    });
    renderBridge({
      video: createMockPersistentVideoValue({
        session: createMockVideoSession({
          contentId: 5,
          fileCount: 3,
          fileIndex: 1,
          queueDriven: true
        })
      }),
      queue
    });
    const call = mediaSession.setActionHandler.mock.calls.find(([a]) => a === 'nexttrack')!;
    (call[1] as () => void)();
    expect(queue.next).toHaveBeenCalled();
  });

  it('動画セッションも音声トラックも無ければメタデータを解除する', () => {
    renderBridge({});
    expect(mediaSession.metadata).toBeNull();
    for (const action of ['play', 'pause', 'previoustrack', 'nexttrack']) {
      expect(mediaSession.setActionHandler).toHaveBeenCalledWith(action, null);
    }
  });
});

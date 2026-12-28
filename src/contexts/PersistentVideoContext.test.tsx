// @vitest-environment jsdom
/**
 * PersistentVideoContext: root 直下に永続する単一 <video> ノードを保持する Provider。
 * セッションの開始/終了/画質切替、DOM 再ペアレント（home host ⇄ viewer slot）を検証する。
 */
import { useEffect, useRef } from 'react';
import { render, screen, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { PersistentVideoProvider } from './PersistentVideoProvider';
import { usePersistentVideo, useVideoSession, type VideoSession } from './PersistentVideoContext';
import { api } from '../services/api';
import { loadVolume } from '../hooks/viewer/videoVolumeStore';
import { loadDefaultRate } from '../hooks/viewer/useVideoDefaultRate';
import { notifyContentsDeleted } from '../utils/contentDeletionBus';
import { resetViewSessionsForTest } from '../hooks/viewer/useViewSession';
import { FakeMediaSource } from '../test-utils/fakeMediaSource';
import { loopKey } from '../hooks/viewer/useVideoLoopSource';
import type { VideoClip } from '../types/video';

vi.mock('../services/api', () => ({
  api: {
    getVideoPlayback: vi.fn(),
    getVideoProgress: vi.fn(),
    putVideoProgress: vi.fn(),
    // 閲覧統計（useMediaViewSession がセッション開始時に呼ぶ）
    startViewSession: vi.fn(),
    beatViewSession: vi.fn()
  }
}));

vi.mock('../hooks/useContentsCache', () => ({ invalidateCache: vi.fn() }));

vi.mock('../hooks/viewer/videoVolumeStore', () => ({
  loadVolume: vi.fn(),
  saveVolume: vi.fn()
}));

vi.mock('../hooks/viewer/useVideoDefaultRate', () => ({
  loadDefaultRate: vi.fn(),
  RATE_OPTIONS: [0.5, 0.75, 1, 1.25, 1.5, 2]
}));

const mockGetPlayback = vi.mocked(api.getVideoPlayback);
const mockGetProgress = vi.mocked(api.getVideoProgress);
const mockPutProgress = vi.mocked(api.putVideoProgress);
const mockStartViewSession = vi.mocked(api.startViewSession);
const mockBeatViewSession = vi.mocked(api.beatViewSession);
const mockLoadVolume = vi.mocked(loadVolume);
const mockLoadDefaultRate = vi.mocked(loadDefaultRate);

const descriptorA = {
  mode: 'direct' as const,
  url: '/a.mp4',
  codec: 'h264' as const,
  height: 720,
  durationMs: 60000,
  fps: 30,
  qualities: ['original' as const, '720p' as const],
  audioTracks: [],
  audioTrack: null
};

const loopClip: VideoClip = {
  contentId: 1,
  fileName: 'c.mp4',
  startMs: 10000,
  endMs: 14000,
  periodSec: 4,
  mime: 'video/mp4',
  parts: [{ startSec: 0 }, { startSec: 2 }]
};

const sessionOf = (contentId: number, overrides: Partial<VideoSession> = {}): VideoSession => ({
  contentId,
  title: 'タイトル',
  thumbnailUrl: null,
  fileCount: 1,
  fileIndex: 0,
  quality: 'original',
  skipResume: false,
  ...overrides
});

function Consumer() {
  const pv = usePersistentVideo();
  const slotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (slotRef.current) pv.mountInto(slotRef.current);
  }, [pv]);

  return (
    <div>
      <span data-testid='session'>{pv.session ? pv.session.contentId : 'none'}</span>
      <span data-testid='descriptor-url'>{pv.descriptor?.url ?? 'none'}</span>
      <span data-testid='descriptor-error'>{pv.error ?? 'none'}</span>
      <span data-testid='audio-only'>{pv.session?.audioOnly ? 'audio-only' : 'normal'}</span>
      <span data-testid='pip-active'>{pv.pip.active ? 'active' : 'inactive'}</span>
      <button onClick={() => pv.openSession(sessionOf(1))}>open-1</button>
      <button onClick={() => pv.openSession(sessionOf(2))}>open-2</button>
      <button onClick={() => pv.openSession(sessionOf(2, { queueDriven: true, skipResume: true }))}>
        open-2-queue
      </button>
      <span data-testid='active-loop'>{pv.activeLoop ? 'looping' : 'none'}</span>
      <span data-testid='abandoned'>{[...pv.abandonedLoops].join(',') || 'none'}</span>
      <button onClick={() => pv.enterLoop(loopClip, 11)}>enter-loop</button>
      <button onClick={() => pv.closeSession()}>close</button>
      <button onClick={() => pv.continueAsAudioOnly()}>continue-audio-only</button>
      <button onClick={() => pv.changeQuality('720p')}>change-quality</button>
      <button onClick={() => pv.changeAudioTrack(1)}>change-audio-track</button>
      <button onClick={() => pv.returnHome()}>return-home</button>
      <div data-testid='slot' ref={slotRef} />
    </div>
  );
}

function NavTo({ to }: { to: string }) {
  const navigate = useNavigate();
  return <button onClick={() => navigate(to)}>{`nav:${to}`}</button>;
}

function renderProvider(initialPath = '/contents/1/view') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <PersistentVideoProvider>
        <Consumer />
        <NavTo to='/contents/1/view' />
        <NavTo to='/contents/2/view' />
        <NavTo to='/contents' />
        <NavTo to='/authors' />
      </PersistentVideoProvider>
    </MemoryRouter>
  );
}

describe('PersistentVideoContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // useViewSession は猶予中のセッションをモジュールレベルに持つためテストごとに初期化する
    resetViewSessionsForTest();
    mockGetPlayback.mockResolvedValue(descriptorA);
    mockGetProgress.mockResolvedValue({ position: 0, isFinished: false });
    mockPutProgress.mockResolvedValue(undefined as never);
    mockStartViewSession.mockResolvedValue(1);
    mockBeatViewSession.mockResolvedValue(undefined);
    mockLoadVolume.mockReturnValue({ volume: 0.4, muted: true });
    mockLoadDefaultRate.mockReturnValue(1.5);
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: true,
      configurable: true
    });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: null,
      configurable: true,
      writable: true
    });
    (document as unknown as { exitPictureInPicture?: () => Promise<void> }).exitPictureInPicture =
      vi.fn().mockResolvedValue(undefined);
  });

  /**
   * 要素は Provider の生涯ずっと残るため、既定で autoplay させると
   * 「セッションを開いていないのに src が付いた瞬間に鳴る」経路が常に開く。
   * 再生の意思は openSession が持つ。
   */
  it('セッションを開くまで autoplay しない', async () => {
    renderProvider();
    const video = screen.getByTestId('slot').querySelector('video')! as HTMLVideoElement;
    expect(video.autoplay).toBe(false);

    await act(async () => {
      screen.getByText('open-1').click();
    });
    expect(video.autoplay).toBe(true);
  });

  it('usePersistentVideo は Provider 外で呼ぶと throw する', () => {
    const Bare = () => {
      usePersistentVideo();
      return null;
    };
    // React はエラーを console.error にも出すため一時的に抑制
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Bare />)).toThrow();
    spy.mockRestore();
  });

  it('初期状態は session=null, descriptor=none', () => {
    renderProvider();
    expect(screen.getByTestId('session').textContent).toBe('none');
    expect(screen.getByTestId('descriptor-url').textContent).toBe('none');
  });

  it('マウント時に永続 video 要素が Consumer のスロットへ再ペアレントされる', () => {
    renderProvider();
    const slot = screen.getByTestId('slot');
    expect(slot.querySelector('video')).not.toBeNull();
  });

  it('openSession で session が設定され getVideoPlayback が呼ばれる', async () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    expect(screen.getByTestId('session').textContent).toBe('1');
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: 'original', fileIndex: 0 })
    );
    await waitFor(() => expect(screen.getByTestId('descriptor-url').textContent).toBe('/a.mp4'));
  });

  it('closeSession で session が null に戻り descriptor もクリアされる', async () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    await waitFor(() => expect(screen.getByTestId('descriptor-url').textContent).toBe('/a.mp4'));
    act(() => screen.getByText('close').click());
    expect(screen.getByTestId('session').textContent).toBe('none');
    await waitFor(() => expect(screen.getByTestId('descriptor-url').textContent).toBe('none'));
  });

  it('returnHome で video 要素が Consumer のスロットから外れる（home host へ戻る）', () => {
    renderProvider();
    const slot = screen.getByTestId('slot');
    expect(slot.querySelector('video')).not.toBeNull();
    act(() => screen.getByText('return-home').click());
    expect(slot.querySelector('video')).toBeNull();
  });

  it('別コンテンツで openSession すると新しい getVideoPlayback 呼び出しになる（テイクオーバー）', async () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    await waitFor(() => expect(mockGetPlayback).toHaveBeenCalledWith(1, expect.anything()));
    act(() => screen.getByText('open-2').click());
    expect(screen.getByTestId('session').textContent).toBe('2');
    await waitFor(() => expect(mockGetPlayback).toHaveBeenCalledWith(2, expect.anything()));
  });

  it('changeQuality で session.quality が更新され再取得される', async () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: 'original', fileIndex: 0 })
    );
    act(() => screen.getByText('change-quality').click());
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: '720p', fileIndex: 0 })
    );
  });

  it('openSession で保存済み音量/ミュート/再生速度を永続 video 要素へ適用する', () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    const video = screen.getByTestId('slot').querySelector('video')!;
    expect(video.volume).toBe(0.4);
    expect(video.muted).toBe(true);
    expect(video.playbackRate).toBe(1.5);
  });

  it('descriptor 解決後に実ソース(src)がアタッチされた後も再生速度が 1.5 のまま維持される', async () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    const video = screen.getByTestId('slot').querySelector('video')! as HTMLVideoElement;
    expect(video.playbackRate).toBe(1.5);
    // descriptor 解決 → useVideoPlayback が video.src を実際にアタッチするまで待つ
    await waitFor(() => expect(video.getAttribute('src')).toBeTruthy());
    expect(video.playbackRate).toBe(1.5);
  });

  it('新ソースの loadedmetadata で音量/ミュート/速度が変化していても再適用される（実ブラウザの src 差替リセット対策）', () => {
    // 実ブラウザでは新しいソース(src差替/hls attachMedia)のロード過程で
    // playbackRate/volume がブラウザ内部的にリセットされ得る（jsdom では再現不可）。
    // openSession 時点の即時適用に加え、loadedmetadata で再適用する防御を検証する。
    renderProvider();
    act(() => screen.getByText('open-1').click());
    const video = screen.getByTestId('slot').querySelector('video')! as HTMLVideoElement;
    expect(video.playbackRate).toBe(1.5);

    // ブラウザ内部リセットを模擬
    act(() => {
      video.playbackRate = 1;
      video.volume = 1;
      video.muted = false;
    });
    act(() => {
      video.dispatchEvent(new Event('loadedmetadata'));
    });

    expect(video.playbackRate).toBe(1.5);
    expect(video.volume).toBe(0.4);
    expect(video.muted).toBe(true);
  });

  it('2回目以降の openSession（別コンテンツ）でも都度、最新の保存値を再適用する', () => {
    // Provider は app 全体で永続するため、同一 Provider マウント内で複数回 openSession
    // されるのが実際のユースケース（SPA ナビゲーションで動画を開き直す）。
    // useVideoController の <video> 初期化 effect は Provider マウント時に一度きりしか
    // 走らないため、この「2回目の openSession」で再適用されることが正しさの核心。
    renderProvider();
    act(() => screen.getByText('open-1').click());
    const video = screen.getByTestId('slot').querySelector('video')!;
    expect(video.playbackRate).toBe(1.5);

    mockLoadVolume.mockReturnValue({ volume: 0.7, muted: false });
    mockLoadDefaultRate.mockReturnValue(0.75);
    act(() => screen.getByText('open-2').click());
    expect(video.volume).toBe(0.7);
    expect(video.muted).toBe(false);
    expect(video.playbackRate).toBe(0.75);
  });

  it('changeQuality では音量/速度を再適用しない（現在値を維持する）', () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    const video = screen.getByTestId('slot').querySelector('video')!;
    act(() => {
      video.volume = 0.9;
      video.playbackRate = 2;
    });
    mockLoadVolume.mockReturnValue({ volume: 0.1, muted: false });
    mockLoadDefaultRate.mockReturnValue(0.5);
    act(() => screen.getByText('change-quality').click());
    expect(video.volume).toBe(0.9);
    expect(video.playbackRate).toBe(2);
  });

  it('changeAudioTrack で session.audioTrack が更新され getVideoPlayback が audioTrack 付きで再取得される', async () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: 'original', fileIndex: 0 })
    );
    act(() => screen.getByText('change-audio-track').click());
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(1, {
        quality: 'original',
        fileIndex: 0,
        audioTrack: 1
      })
    );
  });

  it('changeQuality しても audioTrack は維持される（画質と音声は独立）', async () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: 'original', fileIndex: 0 })
    );
    act(() => screen.getByText('change-audio-track').click());
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(1, {
        quality: 'original',
        fileIndex: 0,
        audioTrack: 1
      })
    );
    act(() => screen.getByText('change-quality').click());
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(1, {
        quality: '720p',
        fileIndex: 0,
        audioTrack: 1
      })
    );
  });

  it('openSession は audioTrack を引き継がない（前のセッションの選択を持ち越さない）', async () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: 'original', fileIndex: 0 })
    );
    act(() => screen.getByText('change-audio-track').click());
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(1, {
        quality: 'original',
        fileIndex: 0,
        audioTrack: 1
      })
    );
    // 別セッションを開く（sessionOf は audioTrack を持たない params のため既定トラックへ戻る）
    act(() => screen.getByText('open-2').click());
    await waitFor(() =>
      expect(mockGetPlayback).toHaveBeenCalledWith(2, { quality: 'original', fileIndex: 0 })
    );
  });

  it('changeAudioTrack では音量/速度を再適用しない（現在値を維持する）', () => {
    renderProvider();
    act(() => screen.getByText('open-1').click());
    const video = screen.getByTestId('slot').querySelector('video')!;
    act(() => {
      video.volume = 0.9;
      video.playbackRate = 2;
    });
    mockLoadVolume.mockReturnValue({ volume: 0.1, muted: false });
    mockLoadDefaultRate.mockReturnValue(0.5);
    act(() => screen.getByText('change-audio-track').click());
    expect(video.volume).toBe(0.9);
    expect(video.playbackRate).toBe(2);
  });

  describe('閲覧統計の配線', () => {
    it('openSession で ms 単位の閲覧セッションが始まる', async () => {
      renderProvider();
      act(() => screen.getByText('open-1').click());

      await waitFor(() =>
        expect(mockStartViewSession).toHaveBeenCalledWith(
          expect.objectContaining({ contentId: 1, fileIndex: 0, unitKind: 'ms' })
        )
      );
    });

    it('画質を切り替えてもセッションは1本のまま（分裂しない）', async () => {
      // changeQuality は setSession で session の参照ごと差し替えるため、session 由来の値を
      // 計測フックへ渡すと切替のたびに新しいセッションが立ち、1本の視聴が複数行に割れる
      renderProvider();
      act(() => screen.getByText('open-1').click());
      await waitFor(() => expect(mockStartViewSession).toHaveBeenCalledTimes(1));

      act(() => screen.getByText('change-quality').click());
      await waitFor(() =>
        expect(mockGetPlayback).toHaveBeenCalledWith(1, { quality: '720p', fileIndex: 0 })
      );

      expect(mockStartViewSession).toHaveBeenCalledTimes(1);
    });

    it('セッションが無い間は計測を開始しない', async () => {
      renderProvider();
      await waitFor(() => expect(screen.getByTestId('session').textContent).toBe('none'));

      expect(mockStartViewSession).not.toHaveBeenCalled();
    });
  });

  describe('Context 分割（高頻度更新の隔離）', () => {
    it('VideoSessionContext のみの consumer は timeupdate で再レンダーされない', async () => {
      // 分割の受け入れ条件: timeupdate（useVideoController が高頻度 setState する）で
      // VideoPlayerContext だけが更新され、セッション購読側（AppLayout 等に相当）は
      // 再レンダーされないこと。
      const renderSpy = vi.fn();
      function SessionOnlyConsumer() {
        renderSpy();
        const s = useVideoSession();
        return <span data-testid='session-only'>{s.session ? s.session.contentId : 'none'}</span>;
      }
      render(
        <MemoryRouter initialEntries={['/contents/1/view']}>
          <PersistentVideoProvider>
            <Consumer />
            <SessionOnlyConsumer />
          </PersistentVideoProvider>
        </MemoryRouter>
      );
      act(() => screen.getByText('open-1').click());
      await waitFor(() => expect(screen.getByTestId('descriptor-url').textContent).toBe('/a.mp4'));
      const video = screen.getByTestId('slot').querySelector('video')!;

      const before = renderSpy.mock.calls.length;
      act(() => {
        video.currentTime = 1;
        video.dispatchEvent(new Event('timeupdate'));
      });
      act(() => {
        video.currentTime = 2;
        video.dispatchEvent(new Event('timeupdate'));
      });

      expect(renderSpy.mock.calls.length).toBe(before);
      expect(screen.getByTestId('session-only').textContent).toBe('1');
    });
  });

  describe('PiP とルート連動のライフサイクル', () => {
    it('viewer ルートに居続けたまま手動で PiP に入っても即座に exit されない（Chrome 回帰防止）', () => {
      // ルート遷移を伴わない「その場で PiP ボタンを押す」操作では、
      // route-invariant effect が「viewer に戻ってきた」と誤判定して
      // pip.exit() を即座に呼んではいけない。
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());
      const video = screen.getByTestId('slot').querySelector('video')!;
      // exit() が呼ばれたかどうかを document.exitPictureInPicture で観測できるようにする
      Object.defineProperty(document, 'pictureInPictureElement', {
        value: video,
        configurable: true
      });

      act(() => video.dispatchEvent(new Event('enterpictureinpicture')));

      expect(screen.getByTestId('pip-active').textContent).toBe('active');
      expect(document.exitPictureInPicture).not.toHaveBeenCalled();
    });

    it('PiP 中に非 viewer ルートへ遷移してもセッションは継続する（停止しない）', async () => {
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());
      const video = screen.getByTestId('slot').querySelector('video')!;
      act(() => video.dispatchEvent(new Event('enterpictureinpicture')));
      expect(screen.getByTestId('pip-active').textContent).toBe('active');

      act(() => screen.getByText('nav:/contents').click());

      expect(screen.getByTestId('session').textContent).toBe('1');
    });

    it('PiP を使わず非 viewer ルートへ遷移するとセッションが停止する', async () => {
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());
      await waitFor(() => expect(screen.getByTestId('descriptor-url').textContent).toBe('/a.mp4'));

      act(() => screen.getByText('nav:/contents').click());

      expect(screen.getByTestId('session').textContent).toBe('none');
    });

    describe('離脱時の挙動が audio（音声のみで続ける）', () => {
      beforeEach(() => localStorage.setItem('ta:video:leaveBehavior', 'audio'));
      afterEach(() => localStorage.removeItem('ta:video:leaveBehavior'));

      it('ビューアー外へ移ってもセッションが残り audioOnly が付く・要素は止めない', async () => {
        renderProvider('/contents/1/view');
        act(() => screen.getByText('open-1').click());
        const video = screen.getByTestId('slot').querySelector('video')!;
        const pause = vi.spyOn(video, 'pause');

        act(() => screen.getByText('nav:/contents').click());

        expect(screen.getByTestId('session').textContent).toBe('1');
        expect(screen.getByTestId('audio-only').textContent).toBe('audio-only');
        expect(pause).not.toHaveBeenCalled();
      });

      it('音声のみのセッションはビューアー外での移動でも閉じない', () => {
        renderProvider('/contents/1/view');
        act(() => screen.getByText('open-1').click());
        act(() => screen.getByText('nav:/contents').click());

        act(() => screen.getByText('nav:/authors').click());

        expect(screen.getByTestId('session').textContent).toBe('1');
        expect(screen.getByTestId('audio-only').textContent).toBe('audio-only');
      });

      it('ビューアーへ戻って開き直すと audioOnly が外れる', () => {
        renderProvider('/contents/1/view');
        act(() => screen.getByText('open-1').click());
        act(() => screen.getByText('nav:/contents').click());
        act(() => screen.getByText('nav:/contents/1/view').click());

        act(() => screen.getByText('open-1').click());

        expect(screen.getByTestId('audio-only').textContent).toBe('normal');
      });

      it('ビューアー外での記述子エラーでは音声のみでも閉じる', async () => {
        renderProvider('/contents/1/view');
        act(() => screen.getByText('open-1').click());
        await waitFor(() =>
          expect(screen.getByTestId('descriptor-url').textContent).toBe('/a.mp4')
        );
        act(() => screen.getByText('nav:/contents').click());
        expect(screen.getByTestId('session').textContent).toBe('1');

        mockGetPlayback.mockRejectedValue(new Error('Content not found'));
        act(() => screen.getByText('change-quality').click());

        await waitFor(() => expect(screen.getByTestId('session').textContent).toBe('none'));
      });
    });

    // ビューアーの「バックグラウンド再生」ボタン: 設定に関係なく、この 1 回だけ音声のみで続ける
    it('continueAsAudioOnly で印を付けてから出ると、設定が stop でも閉じない', () => {
      localStorage.setItem('ta:video:leaveBehavior', 'stop');
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());

      act(() => {
        screen.getByText('continue-audio-only').click();
        screen.getByText('nav:/contents').click();
      });

      expect(screen.getByTestId('session').textContent).toBe('1');
      expect(screen.getByTestId('audio-only').textContent).toBe('audio-only');
      localStorage.removeItem('ta:video:leaveBehavior');
    });

    it('離脱時の挙動が stop なら音声のみにせず閉じる', () => {
      localStorage.setItem('ta:video:leaveBehavior', 'stop');
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());

      act(() => screen.getByText('nav:/contents').click());

      expect(screen.getByTestId('session').textContent).toBe('none');
    });

    it('PiP 中に viewer ルートへ戻ると PiP を抜けてコンテナに復帰する', async () => {
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());
      const video = screen.getByTestId('slot').querySelector('video')!;
      act(() => video.dispatchEvent(new Event('enterpictureinpicture')));
      act(() => screen.getByText('nav:/contents').click());
      expect(screen.getByTestId('session').textContent).toBe('1'); // 継続中

      Object.defineProperty(document, 'pictureInPictureElement', {
        value: video,
        configurable: true
      });
      act(() => screen.getByText('nav:/contents/1/view').click());

      expect(document.exitPictureInPicture).toHaveBeenCalled();
    });

    /**
     * PiP は利用者が明示的に入れたもの。キューが作品を跨いで前進すると
     * viewer→viewer の遷移が起きるが、それを「viewer へ戻ってきた」と見なして
     * 畳むと、曲送りのたびに PiP が消える。
     */
    it('キュー駆動の作品跨ぎ遷移では PiP を抜かない', () => {
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());
      const video = screen.getByTestId('slot').querySelector('video')!;
      act(() => video.dispatchEvent(new Event('enterpictureinpicture')));
      Object.defineProperty(document, 'pictureInPictureElement', {
        value: video,
        configurable: true
      });

      act(() => screen.getByText('open-2-queue').click());
      act(() => screen.getByText('nav:/contents/2/view').click());

      expect(document.exitPictureInPicture).not.toHaveBeenCalled();
      expect(screen.getByTestId('pip-active').textContent).toBe('active');
    });

    it('単発セッションの作品跨ぎ遷移では従来どおり PiP を抜く', () => {
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());
      const video = screen.getByTestId('slot').querySelector('video')!;
      act(() => video.dispatchEvent(new Event('enterpictureinpicture')));
      Object.defineProperty(document, 'pictureInPictureElement', {
        value: video,
        configurable: true
      });

      act(() => screen.getByText('open-2').click());
      act(() => screen.getByText('nav:/contents/2/view').click());

      expect(document.exitPictureInPicture).toHaveBeenCalled();
    });

    it('非 viewer ルート上で PiP を閉じるとセッションが停止・破棄される（D5）', async () => {
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());
      const video = screen.getByTestId('slot').querySelector('video')!;
      act(() => video.dispatchEvent(new Event('enterpictureinpicture')));
      act(() => screen.getByText('nav:/contents').click());
      expect(screen.getByTestId('session').textContent).toBe('1'); // PiP 中は継続

      act(() => video.dispatchEvent(new Event('leavepictureinpicture')));

      expect(screen.getByTestId('session').textContent).toBe('none');
    });

    it('viewer ルート上で PiP を閉じてもセッションは継続する（フルスクリーン復帰扱い）', async () => {
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());
      const video = screen.getByTestId('slot').querySelector('video')!;
      act(() => video.dispatchEvent(new Event('enterpictureinpicture')));

      act(() => video.dispatchEvent(new Event('leavepictureinpicture')));

      expect(screen.getByTestId('session').textContent).toBe('1');
    });
  });

  describe('削除された作品の自動終了', () => {
    it('再生中の作品が削除されるとセッションが破棄される（ミニプレイヤー終了）', async () => {
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());
      const video = screen.getByTestId('slot').querySelector('video')!;
      act(() => video.dispatchEvent(new Event('enterpictureinpicture')));
      act(() => screen.getByText('nav:/contents').click());
      expect(screen.getByTestId('session').textContent).toBe('1');

      Object.defineProperty(document, 'pictureInPictureElement', {
        value: video,
        configurable: true
      });
      act(() => notifyContentsDeleted([1], { permanent: false }));

      expect(screen.getByTestId('session').textContent).toBe('none');
      expect(document.exitPictureInPicture).toHaveBeenCalled();
    });

    it('無関係の作品が削除されてもセッションは継続する', async () => {
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());

      act(() => notifyContentsDeleted([99], { permanent: false }));

      expect(screen.getByTestId('session').textContent).toBe('1');
    });

    it('ビューアー外で再生記述子が取得できなくなったらセッションを破棄する', async () => {
      mockGetPlayback.mockRejectedValue(new Error('Content not found'));
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());
      const video = screen.getByTestId('slot').querySelector('video')!;
      act(() => video.dispatchEvent(new Event('enterpictureinpicture')));
      act(() => screen.getByText('nav:/contents').click());

      await waitFor(() => expect(screen.getByTestId('session').textContent).toBe('none'));
    });

    /**
     * 列を PiP で流している最中に1本壊れていると、セッションごと畳めば PiP 窓が消える。
     * キュー駆動なら**その項目を飛ばすのはキューの責任**なのでここでは何もしない。
     */
    it('キュー駆動なら取得失敗でもセッションを畳まない（飛ばすのはキュー側）', async () => {
      mockGetPlayback.mockRejectedValue(new Error('Content not found'));
      renderProvider('/contents/2/view');
      act(() => screen.getByText('open-2-queue').click());
      const video = screen.getByTestId('slot').querySelector('video')!;
      act(() => video.dispatchEvent(new Event('enterpictureinpicture')));
      act(() => screen.getByText('nav:/contents').click());

      // エラーが state へ届くまで待つ（届く前に見ると素通りする）
      await waitFor(() =>
        expect(screen.getByTestId('descriptor-error').textContent).not.toBe('none')
      );
      expect(screen.getByTestId('session').textContent).toBe('2');
      expect(document.exitPictureInPicture).not.toHaveBeenCalled();
    });

    it('ビューアー上の取得失敗ではセッションを破棄しない（エラー表示に委ねる）', async () => {
      mockGetPlayback.mockRejectedValue(new Error('Failed to probe video'));
      renderProvider('/contents/1/view');
      act(() => screen.getByText('open-1').click());

      await waitFor(() => expect(mockGetPlayback).toHaveBeenCalled());
      expect(screen.getByTestId('session').textContent).toBe('1');
    });
  });

  describe('区間ループ（MSE）', () => {
    // 開かない MediaSource を差し込み、attach が待ち状態のままループ中を保つ（テスト後に必ず戻す）
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
    const stubMse = () => {
      class PendingMS extends FakeMediaSource {
        constructor() {
          super({ describe: () => null });
        }
      }
      vi.stubGlobal('MediaSource', PendingMS);
      URL.createObjectURL = vi.fn(() => 'blob:fake');
      URL.revokeObjectURL = vi.fn();
    };
    afterEach(() => {
      vi.unstubAllGlobals();
      URL.createObjectURL = original.create;
      URL.revokeObjectURL = original.revoke;
    });

    const openAndLoop = async () => {
      renderProvider();
      act(() => screen.getByText('open-1').click());
      await waitFor(() => expect(screen.getByTestId('descriptor-url').textContent).toBe('/a.mp4'));
      act(() => screen.getByText('enter-loop').click());
      expect(screen.getByTestId('active-loop').textContent).toBe('looping');
    };

    it('changeQuality は新しい descriptor が届いた時点でループを抜ける', async () => {
      // 先に抜けると原本への付け直しが resumeAt を使い切り、新しい画質が 0 から始まる
      stubMse();
      await openAndLoop();
      // 実際の API は取得のたびに新しいオブジェクトを返す
      mockGetPlayback.mockResolvedValue({ ...descriptorA });
      act(() => screen.getByText('change-quality').click());
      await waitFor(() => expect(screen.getByTestId('active-loop').textContent).toBe('none'));
    });

    it('changeAudioTrack は新しい descriptor が届いた時点でループを抜ける', async () => {
      // 先に抜けると原本への付け直しが resumeAt を使い切り、新しい画質が 0 から始まる
      stubMse();
      await openAndLoop();
      // 実際の API は取得のたびに新しいオブジェクトを返す
      mockGetPlayback.mockResolvedValue({ ...descriptorA });
      act(() => screen.getByText('change-audio-track').click());
      await waitFor(() => expect(screen.getByTestId('active-loop').textContent).toBe('none'));
    });

    it('closeSession でループを抜ける', async () => {
      stubMse();
      await openAndLoop();
      act(() => screen.getByText('close').click());
      expect(screen.getByTestId('active-loop').textContent).toBe('none');
    });

    it('MSE が使えない環境では onFatal でループを抜け、その区間が諦め記録に入る', async () => {
      // MediaSource を差し込まない（jsdom には無い）→ attachMseLoop が即 onFatal を返す
      renderProvider();
      act(() => screen.getByText('open-1').click());
      await waitFor(() => expect(screen.getByTestId('descriptor-url').textContent).toBe('/a.mp4'));
      act(() => screen.getByText('enter-loop').click());
      await waitFor(() => expect(screen.getByTestId('active-loop').textContent).toBe('none'));
      expect(screen.getByTestId('abandoned').textContent).toBe(loopKey(loopClip));
    });
  });
});

// @vitest-environment jsdom
/**
 * useVideoViewerOrchestrator の ?file= / ?t= / ?restart= クエリパラメータ解釈テスト。
 * PersistentVideoContext（usePersistentVideo）と周辺フックはすべてモックし、
 * orchestrator 単体の openSession 配線だけを検証する。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { resetVideoListPanelForTest } from '../../utils/videoListPanelStore';
import { renderHook, act } from '@testing-library/react';
import { useVideoViewerOrchestrator } from './useVideoViewerOrchestrator';
import { useVideoGestures } from './useVideoGestures';
import { useVideoKeyboard } from './useVideoKeyboard';
import { resetMediaClockForTest, setMediaClock } from '../../utils/mediaClock';

// ---- 全依存フックをモック ----
const mockPersistentVideo = vi.fn();
const mockFullscreen = vi.fn();
const mockBookmarks = vi.fn();
const mockDefaultQuality = vi.fn();
const mockNavigate = vi.fn();
const mockSearchParams = vi.fn();
const mockOpenSession = vi.fn();
const mockChangeQuality = vi.fn();
const mockChangeAudioTrack = vi.fn();
const mockEnterLoop = vi.fn();
const mockExitLoopTo = vi.fn();
const mockUseViewerExitGuard = vi.fn();
const mockLoadLeaveBehavior = vi.fn();
const mockUseVideoLoopClip = vi.fn();

vi.mock('../../contexts/PersistentVideoContext', () => ({
  usePersistentVideo: () => mockPersistentVideo()
}));
vi.mock('./useVideoLoopClip', () => ({
  useVideoLoopClip: (...a: unknown[]) => mockUseVideoLoopClip(...a)
}));
vi.mock('./useVideoFullscreenOrientation', () => ({
  useVideoFullscreenOrientation: (...a: unknown[]) => mockFullscreen(...a)
}));
vi.mock('./useVideoBookmarkModals', () => ({
  useVideoBookmarkModals: (...a: unknown[]) => mockBookmarks(...a)
}));
vi.mock('./useVideoKeyboard', () => ({ useVideoKeyboard: vi.fn() }));
vi.mock('./useVideoGestures', () => ({ useVideoGestures: vi.fn() }));
vi.mock('./useVideoMomentAnnotations', () => ({
  useVideoMomentAnnotations: () => ({ annotations: new Map(), save: vi.fn() })
}));
// shownQuality は純粋関数なので本物を使い、localStorage を読むフックだけ差し替える
vi.mock('./useVideoDefaultQuality', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./useVideoDefaultQuality')>()),
  useVideoDefaultQuality: () => mockDefaultQuality()
}));
vi.mock('./useViewerExitGuard', () => ({
  useViewerExitGuard: (...a: unknown[]) => mockUseViewerExitGuard(...a)
}));
vi.mock('./useVideoLeaveBehavior', () => ({ loadLeaveBehavior: () => mockLoadLeaveBehavior() }));
vi.mock('../useBrowserBackDismiss', () => ({ useBrowserBackDismiss: vi.fn() }));
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [{ get: mockSearchParams }, vi.fn()]
}));

const noopC = {
  currentTime: 0,
  duration: 0,
  playing: false,
  paused: true,
  muted: false,
  buffering: false,
  seeking: false,
  intendPlay: false,
  volume: 1,
  rate: 1,
  togglePlay: vi.fn(),
  toggleMute: vi.fn(),
  seekBy: vi.fn(),
  seek: vi.fn(),
  setVolume: vi.fn(),
  setRate: vi.fn()
};

const content = {
  id: 5,
  title: '',
  bookmarks: [],
  contentTypeId: 'video',
  contentTypeName: '動画',
  maturityRatingId: '',
  maturityRatingLabel: '',
  platformName: '',
  platformType: 'purchase' as const,
  publisherName: '',
  seriesTitle: '',
  seriesId: null,
  authorName: '',
  subscriptionPlanName: '',
  socialMediaAuthorName: null,
  creatorList: [],
  tags: [],
  files: [],
  progress: [],
  priceRecords: [],
  childVariants: [],
  parentContent: null,
  variantGroup: [],
  relatedSeries: [],
  progressPercent: null,
  isCompleted: false,
  totalPages: null,
  score: null,
  volNumber: null,
  releaseDate: null,
  path: null,
  label: null,
  thumbnailUrl: null,
  accessedAt: null,
  createdAt: '',
  updatedAt: ''
};

// useLoopRange（実体を使う）が videoRef.current へ addEventListener するための最小フェイク。
// currentTime は素朴な可変プロパティ（同一オブジェクトを book/nudge/イベント発火の間で使い回す）
function makeMediaEl(currentTime: number) {
  return {
    currentTime,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    play: vi.fn().mockResolvedValue(undefined)
  } as unknown as HTMLVideoElement;
}

function makePip(overrides: Partial<Record<string, unknown>> = {}) {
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

describe('useVideoViewerOrchestrator クエリパラメータ配線', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMediaClockForTest();
    // 一覧の開閉/タブはモジュールストアに持っているためテストごとに初期化する
    resetVideoListPanelForTest();
    mockUseViewerExitGuard.mockReturnValue(mockNavigate);
    mockLoadLeaveBehavior.mockReturnValue('stop');
    mockUseVideoLoopClip.mockReturnValue({ readyClip: null });
    mockPersistentVideo.mockReturnValue({
      videoRef: { current: null },
      c: noopC,
      reloading: false,
      descriptor: null,
      error: null,
      session: null,
      openSession: mockOpenSession,
      closeSession: vi.fn(),
      changeQuality: mockChangeQuality,
      changeAudioTrack: mockChangeAudioTrack,
      mountInto: vi.fn(),
      returnHome: vi.fn(),
      pip: makePip(),
      activeLoop: null,
      enterLoop: mockEnterLoop,
      exitLoopTo: mockExitLoopTo,
      abandonedLoops: new Set<string>(),
      loopIteration: 0
    });
    mockFullscreen.mockReturnValue({ isFullscreen: false, toggle: vi.fn() });
    mockBookmarks.mockReturnValue({});
    mockDefaultQuality.mockReturnValue({ quality: 'original', setQuality: vi.fn() });
  });

  const makeContainerRef = () => ({ current: null });

  it('?file= なし → fileIndex=0 が openSession に渡される', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: null, t: null, file: null })[key] ?? null
    );
    renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
    expect(mockOpenSession).toHaveBeenCalledWith(
      expect.objectContaining({
        contentId: 5,
        fileIndex: 0,
        quality: 'original',
        version: '',
        startAtMs: undefined,
        skipResume: false
      })
    );
  });

  it('useVideoGestures に rotation が第3引数として渡される（handlers 内プロパティでは無効なため）', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: null, t: null, file: null })[key] ?? null
    );
    renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
    const call = vi.mocked(useVideoGestures).mock.calls[0];
    // 非回転時は 0。修正前は第3引数が渡されず undefined（= CSS 回転中のシーク方向判定が効かない）だった
    expect(call[2]).toBe(0);
  });

  it('?file=2 → fileIndex=2 が openSession に渡される', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: null, t: null, file: '2' })[key] ?? null
    );
    renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
    expect(mockOpenSession).toHaveBeenCalledWith(expect.objectContaining({ fileIndex: 2 }));
  });

  it('?file=2&t=30000 → fileIndex=2 かつ startAtMs=30000', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: null, t: '30000', file: '2' })[key] ?? null
    );
    renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
    expect(mockOpenSession).toHaveBeenCalledWith(
      expect.objectContaining({ fileIndex: 2, startAtMs: 30000 })
    );
  });

  it('?file=abc (無効) → fileIndex=0 にフォールバック', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: null, t: null, file: 'abc' })[key] ?? null
    );
    renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
    expect(mockOpenSession).toHaveBeenCalledWith(expect.objectContaining({ fileIndex: 0 }));
  });

  it('?restart=1 → skipResume=true', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: '1', t: null, file: null })[key] ?? null
    );
    renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
    expect(mockOpenSession).toHaveBeenCalledWith(expect.objectContaining({ skipResume: true }));
  });

  it('changeQuality は pv.changeQuality を呼ぶだけで openSession は再呼び出ししない', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: null, t: null, file: null })[key] ?? null
    );
    const { result } = renderHook(() =>
      useVideoViewerOrchestrator(content as never, makeContainerRef() as never)
    );
    mockOpenSession.mockClear();
    result.current.changeQuality('720p');
    expect(mockOpenSession).not.toHaveBeenCalled();
    expect(mockChangeQuality).toHaveBeenCalledWith('720p');
  });

  it('audio.onChange（changeAudioTrack）は pv.changeAudioTrack を呼ぶだけで openSession は再呼び出ししない', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: null, t: null, file: null })[key] ?? null
    );
    const { result } = renderHook(() =>
      useVideoViewerOrchestrator(content as never, makeContainerRef() as never)
    );
    mockOpenSession.mockClear();
    result.current.audio.onChange(1);
    expect(mockOpenSession).not.toHaveBeenCalled();
    expect(mockChangeAudioTrack).toHaveBeenCalledWith(1);
  });

  it('openSession の引数に audioTrack を含めない（選択を記憶しない）', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: null, t: null, file: null })[key] ?? null
    );
    renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
    const params = mockOpenSession.mock.calls[0][0] as Record<string, unknown>;
    expect(params).not.toHaveProperty('audioTrack');
  });

  it('audio.tracks / audio.current は descriptor の値をそのまま返す', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: null, t: null, file: null })[key] ?? null
    );
    const tracks = [
      { index: 0, language: 'jpn', title: null, channels: 2, codec: 'aac', isDefault: true }
    ];
    mockPersistentVideo.mockReturnValue({
      ...mockPersistentVideo(),
      descriptor: { audioTracks: tracks, audioTrack: 0 }
    });
    const { result } = renderHook(() =>
      useVideoViewerOrchestrator(content as never, makeContainerRef() as never)
    );
    expect(result.current.audio.tracks).toBe(tracks);
    expect(result.current.audio.current).toBe(0);
  });

  it('pip が戻り値にそのまま含まれる（コントロールバーの PiP ボタンが参照する）', () => {
    mockSearchParams.mockImplementation(
      (key: string) => ({ restart: null, t: null, file: null })[key] ?? null
    );
    const { result } = renderHook(() =>
      useVideoViewerOrchestrator(content as never, makeContainerRef() as never)
    );
    expect(result.current.pip.supported).toBe(true);
  });

  describe('loop（A-B 区間リピート）', () => {
    beforeEach(() => {
      mockSearchParams.mockImplementation(
        (key: string) => ({ restart: null, t: null, file: null })[key] ?? null
      );
    });

    it('loop（useLoopRange の戻り値）を返す', () => {
      const { result } = renderHook(() =>
        useVideoViewerOrchestrator(content as never, makeContainerRef() as never)
      );
      expect(result.current.loop.range.phase).toBe('off');
    });

    it('画質を切り替えてもループが保持され、復帰位置(0)で誤発火しない', () => {
      const el = makeMediaEl(5);
      mockPersistentVideo.mockReturnValue({
        ...mockPersistentVideo(),
        videoRef: { current: el },
        c: { ...noopC, duration: 100, seek: vi.fn() }
      });
      const { result } = renderHook(() =>
        useVideoViewerOrchestrator(content as never, makeContainerRef() as never)
      );

      act(() => result.current.loop.toggle()); // A = 5
      el.currentTime = 8;
      act(() => result.current.loop.toggle()); // A-B 確定（5-8）
      expect(result.current.loop.range).toMatchObject({ phase: 'looping', a: 5, b: 8 });
      // 区間の確定時に A へ戻す seek が 1 回走るので、ここから「誤発火」だけを数える
      vi.mocked(mockPersistentVideo().c.seek).mockClear();

      // changeQuality は resumeAtRef へ現在位置を積んで session の1フィールドだけ更新する作り。
      // contentId/fileIndex は変わらないため resetKey も変わらず、ループは解除されないはず
      act(() => result.current.changeQuality('720p'));
      expect(result.current.loop.range).toMatchObject({ phase: 'looping', a: 5, b: 8 });

      // 貼替中に currentTime が一度 0 へ戻る（0 は B(8) を越えないため巻き戻しは起きない）
      const timeupdate = vi
        .mocked(el.addEventListener)
        .mock.calls.find(([event]) => event === 'timeupdate')?.[1] as (() => void) | undefined;
      expect(timeupdate).toBeDefined();
      el.currentTime = 0;
      act(() => timeupdate?.());
      expect(mockPersistentVideo().c.seek).not.toHaveBeenCalled();
    });

    it('fileIndex が変わるとループが解除される', () => {
      const el = makeMediaEl(5);
      mockPersistentVideo.mockReturnValue({
        ...mockPersistentVideo(),
        videoRef: { current: el },
        c: { ...noopC, duration: 100 }
      });
      const { result, rerender } = renderHook(() =>
        useVideoViewerOrchestrator(content as never, makeContainerRef() as never)
      );

      act(() => result.current.loop.toggle());
      el.currentTime = 8;
      act(() => result.current.loop.toggle());
      expect(result.current.loop.range.phase).toBe('looping');

      mockSearchParams.mockImplementation(
        (key: string) => ({ restart: null, t: null, file: '1' })[key] ?? null
      );
      rerender();

      expect(result.current.loop.range.phase).toBe('off');
    });

    describe('区間リピートの配線（useVideoLoopWiring）', () => {
      it('クリップが無ければ B を越えた巻き戻しは c.seek(A) だけ', () => {
        const el = makeMediaEl(5);
        const seekSpy = vi.fn();
        mockPersistentVideo.mockReturnValue({
          ...mockPersistentVideo(),
          videoRef: { current: el },
          c: { ...noopC, duration: 100, seek: seekSpy },
          descriptor: { mode: 'direct', audioTrack: 0 }
        });
        const { result } = renderHook(() =>
          useVideoViewerOrchestrator(content as never, makeContainerRef() as never)
        );

        act(() => result.current.loop.toggle()); // A = 5
        el.currentTime = 8;
        act(() => result.current.loop.toggle()); // A-B 確定（5-8）

        const timeupdate = vi
          .mocked(el.addEventListener)
          .mock.calls.find(([event]) => event === 'timeupdate')?.[1] as (() => void) | undefined;
        el.currentTime = 8.1; // B(8) を越える
        act(() => timeupdate?.());

        expect(seekSpy).toHaveBeenCalledWith(5);
        expect(mockEnterLoop).not.toHaveBeenCalled();
      });

      it('ループ中は今の A/B と音声トラック・fps でクリップを要求する', () => {
        const el = makeMediaEl(5);
        mockPersistentVideo.mockReturnValue({
          ...mockPersistentVideo(),
          videoRef: { current: el },
          c: { ...noopC, duration: 100 },
          descriptor: { mode: 'direct', audioTrack: 2, fps: 24 }
        });
        const { result } = renderHook(() =>
          useVideoViewerOrchestrator(content as never, makeContainerRef() as never)
        );

        act(() => result.current.loop.toggle());
        el.currentTime = 8;
        act(() => result.current.loop.toggle());

        expect(mockUseVideoLoopClip).toHaveBeenLastCalledWith(
          expect.objectContaining({
            descriptorMode: 'direct',
            audioTrackIndex: 2,
            loopPhase: 'looping',
            aMs: 5000,
            bMs: 8000,
            frameRate: 24
          })
        );
      });
    });
  });

  describe('離脱時の自動PiP（onLeave）', () => {
    const getOnLeave = () => mockUseViewerExitGuard.mock.calls[0][2] as () => void;

    beforeEach(() => {
      mockSearchParams.mockImplementation(
        (key: string) => ({ restart: null, t: null, file: null })[key] ?? null
      );
    });

    it('設定が「停止して閉じる」のとき onLeave は pip.toggle を呼ばない', () => {
      mockLoadLeaveBehavior.mockReturnValue('stop');
      const pip = makePip();
      mockPersistentVideo.mockReturnValue({
        ...mockPersistentVideo(),
        pip
      });
      renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
      getOnLeave()();
      expect(pip.toggle).not.toHaveBeenCalled();
    });

    it('設定が「自動でPiP」かつ pip.supported=true のとき onLeave は pip.toggle を呼ぶ', () => {
      mockLoadLeaveBehavior.mockReturnValue('pip');
      const pip = makePip({ supported: true, active: false });
      mockPersistentVideo.mockReturnValue({
        ...mockPersistentVideo(),
        pip
      });
      renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
      getOnLeave()();
      expect(pip.toggle).toHaveBeenCalledTimes(1);
    });

    it('pip.supported=false のとき「自動でPiP」設定でも onLeave は pip.toggle を呼ばない', () => {
      mockLoadLeaveBehavior.mockReturnValue('pip');
      const pip = makePip({ supported: false });
      mockPersistentVideo.mockReturnValue({
        ...mockPersistentVideo(),
        pip
      });
      renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
      getOnLeave()();
      expect(pip.toggle).not.toHaveBeenCalled();
    });

    it('既に pip.active=true のとき onLeave は pip.toggle を呼ばない（常に継続、設定は無関係）', () => {
      mockLoadLeaveBehavior.mockReturnValue('pip');
      const pip = makePip({ supported: true, active: true });
      mockPersistentVideo.mockReturnValue({
        ...mockPersistentVideo(),
        pip
      });
      renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
      getOnLeave()();
      expect(pip.toggle).not.toHaveBeenCalled();
    });

    it('pip.toggle() が reject しても例外を投げない（transient activation 欠如フォールバック）', async () => {
      mockLoadLeaveBehavior.mockReturnValue('pip');
      const pip = makePip({
        supported: true,
        active: false,
        toggle: vi.fn().mockRejectedValue(new Error('not allowed'))
      });
      mockPersistentVideo.mockReturnValue({
        ...mockPersistentVideo(),
        pip
      });
      renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
      expect(() => getOnLeave()()).not.toThrow();
    });
  });

  describe('mediaClock（MSE 継ぎ目なしループ中の原本の時刻）', () => {
    // 要素の時刻は伸び続け、原本の時刻は 100 を引いた値、という clock
    const seekSpy = vi.fn();
    const clock = { read: (e: HTMLMediaElement) => e.currentTime - 100, seek: seekSpy };

    beforeEach(() => {
      mockSearchParams.mockImplementation(
        (key: string) => ({ restart: null, t: null, file: null })[key] ?? null
      );
    });

    it('コマ送りは clock の原本の時刻を基準に読み、clock 経由でシークする', () => {
      const el = makeMediaEl(105);
      (el as unknown as { pause: () => void }).pause = vi.fn();
      setMediaClock(el, clock);
      mockPersistentVideo.mockReturnValue({
        ...mockPersistentVideo(),
        videoRef: { current: el },
        descriptor: { fps: 10, qualities: [], audioTracks: [], audioTrack: null },
        c: { ...noopC, duration: 100, seek: vi.fn() }
      });
      renderHook(() => useVideoViewerOrchestrator(content as never, makeContainerRef() as never));
      const handlers = vi.mocked(useVideoKeyboard).mock.calls.at(-1)?.[0] as Record<
        string,
        () => void
      >;
      handlers['frame-fwd']();
      // 原本 5.0 秒 = フレーム 50 → 次は 51（中央 5.15 秒）
      expect(seekSpy).toHaveBeenCalledWith(el, expect.closeTo(5.15, 9));
      expect(el.currentTime).toBe(105);
    });

    it('画質切替の復帰位置（switchTarget）は clock の原本の時刻', () => {
      const el = makeMediaEl(107);
      setMediaClock(el, clock);
      const base = { ...mockPersistentVideo(), videoRef: { current: el } };
      mockPersistentVideo.mockReturnValue(base);
      const { result, rerender } = renderHook(() =>
        useVideoViewerOrchestrator(content as never, makeContainerRef() as never)
      );
      act(() => result.current.changeQuality('720p'));
      mockPersistentVideo.mockReturnValue({ ...base, reloading: true });
      rerender();
      expect(result.current.c.currentTime).toBe(7);
    });
  });
});

// @vitest-environment jsdom
/**
 * PersistentAudioContext: アプリ全体で永続する <audio> と再生キューの Provider。
 * キュー操作（置換/ジャンプ/追加/並べ替え/削除）、トラック前進（ended）、
 * エラースキップ+ループガード、video との排他、sessionStorage 復元を検証する。
 */
import { useEffect } from 'react';
import { render, screen, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { PersistentVideoProvider } from './PersistentVideoProvider';
import { usePersistentVideo } from './PersistentVideoContext';
import { PersistentAudioProvider } from './PersistentAudioProvider';
import { useAudioQueue, useAudioPlayer } from './PersistentAudioContext';
import { STORAGE_KEY } from './audioQueuePersistence';
import { useAudioViewerOrchestrator } from '../hooks/viewer/useAudioViewerOrchestrator';
import {
  useAudioResumeEnabled,
  resetAudioResumeEnabledForTest
} from '../hooks/viewer/useAudioResumeEnabled';
import { createMockContentDetail } from '../test-utils/mockContentDetail';
import { api } from '../services/api';
import { notifyContentsDeleted } from '../utils/contentDeletionBus';
import { resetAudioAvailabilityForTest } from './audioTrackAvailability';
import { resetViewSessionsForTest } from '../hooks/viewer/useViewSession';
import type { AudioQueueItem } from '../utils/audioQueue';

vi.mock('../services/api', () => ({
  api: {
    getVideoPlayback: vi.fn(),
    getVideoProgress: vi.fn(),
    putVideoProgress: vi.fn(),
    // 閲覧統計（useMediaViewSession がトラック開始時に呼ぶ）
    startViewSession: vi.fn(),
    beatViewSession: vi.fn(),
    // しおりの評価・タグ（useAudioViewerOrchestrator → useVideoMomentAnnotations がマウント時に引く）
    getMomentAnnotations: vi.fn(() => Promise.resolve([]))
  }
}));

vi.mock('../hooks/useContentsCache', () => ({ invalidateCache: vi.fn() }));

const mockGetProgress = vi.mocked(api.getVideoProgress);
const mockPutProgress = vi.mocked(api.putVideoProgress);
const mockGetPlayback = vi.mocked(api.getVideoPlayback);
const mockStartViewSession = vi.mocked(api.startViewSession);
const mockBeatViewSession = vi.mocked(api.beatViewSession);

function item(
  contentId: number,
  fileIndex: number,
  over?: Partial<AudioQueueItem>
): AudioQueueItem {
  return {
    contentId,
    fileIndex,
    kind: 'audio',
    fileName: `${contentId}-${fileIndex}.mp3`,
    durationMs: 60000,
    contentTitle: `作品${contentId}`,
    thumbnailUrl: `/thumb/${contentId}.jpg`,
    ...over
  };
}

let audioEl: HTMLAudioElement | null = null;

function Consumer() {
  const q = useAudioQueue();
  const ap = useAudioPlayer();

  useEffect(() => {
    audioEl = ap.audioRef.current;
  }, [ap]);

  return (
    <div>
      <span data-testid='queue-len'>{q.queue.length}</span>
      <span data-testid='current'>
        {q.currentItem ? `${q.currentItem.contentId}:${q.currentItem.fileIndex}` : 'none'}
      </span>
      <span data-testid='track-error'>{ap.trackError ?? 'none'}</span>
      <span data-testid='repeat'>{q.repeatMode}</span>
      <button onClick={() => q.cycleRepeatMode()}>cycle-repeat</button>
      <button onClick={() => q.setRepeatMode('one')}>set-repeat-one</button>
      <button onClick={() => q.playContent([item(1, 0), item(1, 1)])}>play-c1</button>
      <button onClick={() => q.playContent([item(1, 0), item(1, 1)], { fileIndex: 1 })}>
        play-c1-t1
      </button>
      <button onClick={() => q.playContent([item(1, 0), item(1, 1)], { startAtMs: 5000 })}>
        play-c1-at-5s
      </button>
      {/* プログレスバー長押し等の明示シーク相当。seek:true は再生中の同一トラックでもガードをバイパスする */}
      <button
        onClick={() => q.playContent([item(1, 0), item(1, 1)], { startAtMs: 5000, seek: true })}
      >
        play-c1-seek-5s
      </button>
      {/* useAudioViewerOrchestrator は restart を常に確定した真偽値で渡す（?restart=1 が無ければ false）。
          restart を省略する他のボタンとは違い、この形を明示的に再現する */}
      <button
        onClick={() =>
          q.playContent([item(1, 0), item(1, 1)], {
            fileIndex: 0,
            startAtMs: undefined,
            restart: false
          })
        }
      >
        play-c1-orchestrator-shape
      </button>
      <button onClick={() => q.playContent([item(2, 0)])}>play-c2</button>
      {/* 複数作品の列。playContent と違い先頭作品で照合しないことを確かめる */}
      <button onClick={() => q.playQueue([item(1, 0), item(2, 0), item(3, 0)], 1)}>
        play-queue-at-1
      </button>
      <button onClick={() => q.playQueue([item(1, 0), item(2, 0)])}>play-queue-default</button>
      <button onClick={() => q.playQueue([item(1, 0), item(2, 0)], 99)}>play-queue-oob</button>
      <button onClick={() => q.playQueue([])}>play-queue-empty</button>
      <button onClick={() => q.enqueueContent([item(2, 0)])}>enqueue-c2</button>
      <button onClick={() => q.enqueueContent([item(1, 0), item(1, 1)])}>enqueue-c1</button>
      <button onClick={() => q.playAt(1)}>play-at-1</button>
      <button onClick={() => q.next()}>next</button>
      <button onClick={() => q.prev()}>prev</button>
      <button onClick={() => q.reorder(0, 1)}>reorder-0-1</button>
      <button onClick={() => q.removeAt(0)}>remove-0</button>
      <button onClick={() => q.clearQueue()}>clear</button>
      {/* 音声→動画の混在キュー。装置をまたぐ前進を観測する */}
      <button onClick={() => q.playQueue([item(1, 0), videoItem(2, 0)], 0)}>
        play-audio-then-video
      </button>
      <button onClick={() => q.playQueue([videoItem(2, 0), item(3, 0)], 0)}>
        play-video-then-audio
      </button>
      <button onClick={() => q.playQueue([videoItem(9, 0)], 0)}>play-video9-only</button>
      {/* 同一作品の複数ファイル。ビューアーのセッションは URL 由来なので URL が動く必要がある */}
      <button onClick={() => q.playQueue([videoItem(2, 0), videoItem(2, 1)], 0)}>
        play-video2-files
      </button>
      <button onClick={() => q.playQueue([videoItem(9, 0), item(3, 0)], 0)}>
        play-video9-then-audio
      </button>
    </div>
  );
}

const videoItem = (contentId: number, fileIndex = 0) =>
  item(contentId, fileIndex, { kind: 'video' });

/** 追従遷移の観測用。MemoryRouter は Routes 無しでも location を更新する */
function LocationProbe() {
  const { pathname, search } = useLocation();
  return <span data-testid='here'>{`${pathname}${search}`}</span>;
}

function NavTo({ to }: { to: string }) {
  const navigate = useNavigate();
  return <button onClick={() => navigate(to)}>{`nav:${to}`}</button>;
}

function VideoConsumer() {
  const pv = usePersistentVideo();
  return (
    <div>
      <span data-testid='video-session'>{pv.session ? pv.session.contentId : 'none'}</span>
      <button onClick={() => pv.continueAsAudioOnly()}>continue-audio-only</button>
      <button
        onClick={() =>
          pv.openSession({
            contentId: 9,
            title: 'v',
            thumbnailUrl: null,
            fileCount: 1,
            fileIndex: 0,
            quality: 'original',
            skipResume: false
          })
        }
      >
        open-video
      </button>
      {/* キュー由来のセッション。音声が鳴っても畳まれない（装置の所有権が移るだけ）。
          ビューアーに滞在している間はキューではなくビューアーが開くため、その役を代行する */}
      {[9, 2].map((id) => (
        <button
          key={id}
          onClick={() =>
            pv.openSession({
              contentId: id,
              title: 'v',
              thumbnailUrl: null,
              fileCount: 1,
              fileIndex: 0,
              quality: 'original',
              skipResume: true,
              queueDriven: true
            })
          }
        >
          {`open-video-queue-${id}`}
        </button>
      ))}
    </div>
  );
}

function renderProviders(initialPath = '/contents') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <PersistentVideoProvider>
        <PersistentAudioProvider>
          <Consumer />
          <VideoConsumer />
          <LocationProbe />
          <NavTo to='/contents' />
        </PersistentAudioProvider>
      </PersistentVideoProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  // useAudioResumeEnabled / audioTrackAvailability / useViewSession はモジュールレベル状態を
  // 持つためテストごとに初期化
  resetAudioResumeEnabledForTest();
  resetAudioAvailabilityForTest();
  resetViewSessionsForTest();
  vi.unstubAllGlobals();
  // 既定は「実在する」応答。削除検知のテストだけ個別に 404 を stub する
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 206 })));
  audioEl = null;
  mockGetProgress.mockResolvedValue({ position: 0, isFinished: false });
  mockPutProgress.mockResolvedValue({ position: 0, isFinished: true });
  mockStartViewSession.mockResolvedValue(1);
  mockBeatViewSession.mockResolvedValue(undefined);
  mockGetPlayback.mockResolvedValue({
    mode: 'direct',
    url: '/v.mp4',
    codec: 'h264',
    height: 720,
    durationMs: 60000,
    fps: 30,
    qualities: ['original']
  } as never);
  // jsdom は HTMLMediaElement.play/pause を実装しないためスタブする
  Object.defineProperty(HTMLMediaElement.prototype, 'play', {
    value: vi.fn().mockResolvedValue(undefined),
    configurable: true,
    writable: true
  });
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
    value: vi.fn(),
    configurable: true,
    writable: true
  });
});

describe('PersistentAudioContext', () => {
  it('useAudioQueue は Provider 外で呼ぶと throw する', () => {
    const Bare = () => {
      useAudioQueue();
      return null;
    };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Bare />)).toThrow();
    spy.mockRestore();
  });

  it('初期状態は空キュー', () => {
    renderProviders();
    expect(screen.getByTestId('queue-len').textContent).toBe('0');
    expect(screen.getByTestId('current').textContent).toBe('none');
  });

  describe('playQueue', () => {
    /**
     * playContent は先頭作品の contentId でキュー内を探すため、複数作品の列で
     * 作品Bの行を押すと先頭にある作品Aの同じ fileIndex へ飛ぶ。playQueue は列を
     * そのまま渡し index で位置を決めるので取り違えが起きない。
     */
    it('指定 index のトラックから再生する', () => {
      renderProviders();
      act(() => screen.getByText('play-queue-at-1').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('3');
      expect(screen.getByTestId('current').textContent).toBe('2:0');
      expect(audioEl!.autoplay).toBe(true);
    });

    it('startIndex 省略時は先頭から', () => {
      renderProviders();
      act(() => screen.getByText('play-queue-default').click());
      expect(screen.getByTestId('current').textContent).toBe('1:0');
    });

    it('範囲外の startIndex は先頭へ丸める', () => {
      renderProviders();
      act(() => screen.getByText('play-queue-oob').click());
      expect(screen.getByTestId('current').textContent).toBe('1:0');
    });

    it('空の列では何もしない', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('play-queue-empty').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('2');
    });

    // 既存のキューを丸ごと置き換える（playContent のジャンプ挙動とは違う）
    it('既にキューにある作品でもジャンプせず列ごと置き換える', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('2');
      act(() => screen.getByText('play-queue-at-1').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('3');
      expect(screen.getByTestId('current').textContent).toBe('2:0');
    });
  });

  describe('playContent', () => {
    it('キューを作品トラックで置換し、先頭から自動再生する', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('2');
      expect(screen.getByTestId('current').textContent).toBe('1:0');
      expect(audioEl!.src).toContain('/api/contents/1/audio/file?fileIndex=0');
      expect(audioEl!.autoplay).toBe(true);
    });

    it('fileIndex 指定でそのトラックから開始する', () => {
      renderProviders();
      act(() => screen.getByText('play-c1-t1').click());
      expect(screen.getByTestId('current').textContent).toBe('1:1');
    });

    it('同一 contentId が既にキューにある場合は置換せずジャンプする', () => {
      renderProviders();
      act(() => screen.getByText('play-c2').click());
      act(() => screen.getByText('enqueue-c1').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('3');
      // c1 はキュー内（index 1,2）に存在 → キューを保ったままジャンプ
      act(() => screen.getByText('play-c1-t1').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('3');
      expect(screen.getByTestId('current').textContent).toBe('1:1');
    });

    it('キューに無い作品を開くと全置換する', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('play-c2').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('1');
      expect(screen.getByTestId('current').textContent).toBe('2:0');
    });
  });

  describe('enqueueContent', () => {
    it('末尾に追加し、再生中トラックは変わらない', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('enqueue-c2').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('3');
      expect(screen.getByTestId('current').textContent).toBe('1:0');
    });

    it('空キューへの追加は currentIndex=0 になるが自動再生しない', () => {
      renderProviders();
      act(() => screen.getByText('enqueue-c2').click());
      expect(screen.getByTestId('current').textContent).toBe('2:0');
      expect(audioEl!.autoplay).toBe(false);
      expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    });

    it('重複トラックはスキップされる', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('enqueue-c1').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('2');
    });
  });

  describe('トラック操作', () => {
    it('playAt / next / prev でトラックが切り替わる', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('play-at-1').click());
      expect(screen.getByTestId('current').textContent).toBe('1:1');
      act(() => screen.getByText('prev').click());
      expect(screen.getByTestId('current').textContent).toBe('1:0');
      act(() => screen.getByText('next').click());
      expect(screen.getByTestId('current').textContent).toBe('1:1');
    });

    it('末尾で next しても進まない', () => {
      renderProviders();
      act(() => screen.getByText('play-c2').click());
      act(() => screen.getByText('next').click());
      expect(screen.getByTestId('current').textContent).toBe('2:0');
    });

    it('reorder で並べ替わり currentIndex が追従する', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('reorder-0-1').click());
      // 再生中(1:0)が index1 へ移動しても現在トラックは変わらない
      expect(screen.getByTestId('current').textContent).toBe('1:0');
    });

    it('removeAt で削除される', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('play-at-1').click());
      act(() => screen.getByText('remove-0').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('1');
      expect(screen.getByTestId('current').textContent).toBe('1:1');
    });

    it('clearQueue で空になり src も外れる', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('clear').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('0');
      expect(audioEl!.getAttribute('src')).toBeNull();
    });

    it('再生中の clearQueue は現在トラックだけ残す', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('play-at-1').click());
      Object.defineProperty(audioEl!, 'paused', { value: false, configurable: true });
      act(() => screen.getByText('clear').click());
      expect(screen.getByTestId('queue-len').textContent).toBe('1');
      expect(screen.getByTestId('current').textContent).toBe('1:1');
      expect(audioEl!.getAttribute('src')).not.toBeNull();
    });
  });

  describe('閲覧統計の配線', () => {
    it('トラックを再生すると ms 単位の閲覧セッションが始まる', async () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());

      await waitFor(() =>
        expect(mockStartViewSession).toHaveBeenCalledWith(
          expect.objectContaining({ contentId: 1, fileIndex: 0, unitKind: 'ms' })
        )
      );
    });

    it('曲送りでトラックごとに別のセッションになる', async () => {
      // アルバムは contentId が同じまま fileIndex だけ変わる。トラックが変われば
      // 別セッションとして数えるのが正しい
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      await waitFor(() => expect(mockStartViewSession).toHaveBeenCalledTimes(1));

      act(() => screen.getByText('next').click());

      await waitFor(() =>
        expect(mockStartViewSession).toHaveBeenCalledWith(
          expect.objectContaining({ contentId: 1, fileIndex: 1, unitKind: 'ms' })
        )
      );
    });

    it('キューが空の間は計測を開始しない', async () => {
      renderProviders();
      await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('none'));

      expect(mockStartViewSession).not.toHaveBeenCalled();
    });
  });

  describe('再生中の開き直し（再生継続）', () => {
    it('seek 指定なしの playContent は無視される（カード単純クリック/キャッシュ位置再開相当。古い位置へ巻き戻らない）', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      Object.defineProperty(audioEl!, 'paused', { value: false, configurable: true });
      audioEl!.currentTime = 30;
      act(() => screen.getByText('play-c1-at-5s').click());
      // startAtMs が反映されないため loadedmetadata 後もシークされない
      act(() => audioEl!.dispatchEvent(new Event('loadedmetadata')));
      expect(audioEl!.currentTime).toBe(30);
      expect(screen.getByTestId('current').textContent).toBe('1:0');
    });

    it('seek:true の playContent は再生中でも新しい位置へ反映される（プログレスバー長押しシーク相当）', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      Object.defineProperty(audioEl!, 'paused', { value: false, configurable: true });
      audioEl!.currentTime = 30;
      act(() => screen.getByText('play-c1-seek-5s').click());
      act(() => audioEl!.dispatchEvent(new Event('loadedmetadata')));
      expect(audioEl!.currentTime).toBe(5);
    });

    it('停止中の同一トラックへの playContent は従来通り開始位置を反映する', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      audioEl!.currentTime = 30;
      act(() => screen.getByText('play-c1-at-5s').click());
      act(() => audioEl!.dispatchEvent(new Event('loadedmetadata')));
      expect(audioEl!.currentTime).toBe(5);
    });
  });

  describe('自動再開 ON/OFF 設定（playContent 経路のみ対象）', () => {
    it('既定（未設定=ON）では playContent でサーバ進捗を取得する', async () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      await waitFor(() => expect(mockGetProgress).toHaveBeenCalledTimes(1));
    });

    it('OFF（ta:audio:resumeEnabled=false）では playContent でもサーバ進捗を取得しない', () => {
      localStorage.setItem('ta:audio:resumeEnabled', 'false');
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      expect(mockGetProgress).not.toHaveBeenCalled();
    });

    it('OFF でもキュー内切替（next 等）は元々進捗を取得しない（既存仕様を維持）', async () => {
      localStorage.setItem('ta:audio:resumeEnabled', 'false');
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('next').click());
      expect(mockGetProgress).not.toHaveBeenCalled();
    });

    it('OFF: 呼び出し元が restart=false を明示していても（実際の viewer の呼び出し形）resume をスキップする', () => {
      localStorage.setItem('ta:audio:resumeEnabled', 'false');
      renderProviders();
      act(() => screen.getByText('play-c1-orchestrator-shape').click());
      expect(mockGetProgress).not.toHaveBeenCalled();
    });

    it('ON: restart=false を明示していても通常通り resume する（明示的な restart=true のみ強制スキップ）', async () => {
      renderProviders();
      act(() => screen.getByText('play-c1-orchestrator-shape').click());
      await waitFor(() => expect(mockGetProgress).toHaveBeenCalledTimes(1));
    });
  });

  describe('キュー内トラック切替は進捗を無視（先頭から再生）', () => {
    it('playAt / prev / next での切替はサーバ進捗を取得しない', async () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      await waitFor(() => expect(mockGetProgress).toHaveBeenCalledTimes(1));
      act(() => screen.getByText('play-at-1').click());
      act(() => screen.getByText('prev').click());
      act(() => screen.getByText('next').click());
      expect(mockGetProgress).toHaveBeenCalledTimes(1);
    });

    it('ended の自動前進先でもサーバ進捗を取得しない', async () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      await waitFor(() => expect(mockGetProgress).toHaveBeenCalledTimes(1));
      act(() => audioEl!.dispatchEvent(new Event('ended')));
      expect(screen.getByTestId('current').textContent).toBe('1:1');
      expect(mockGetProgress).toHaveBeenCalledTimes(1);
    });
  });

  describe('リピートモード', () => {
    it('cycleRepeatMode は none → all → one → none と循環し永続化される', () => {
      renderProviders();
      expect(screen.getByTestId('repeat').textContent).toBe('none');
      act(() => screen.getByText('cycle-repeat').click());
      expect(screen.getByTestId('repeat').textContent).toBe('all');
      expect(localStorage.getItem('ta:audio:repeatMode')).toBe('all');
      act(() => screen.getByText('cycle-repeat').click());
      expect(screen.getByTestId('repeat').textContent).toBe('one');
      act(() => screen.getByText('cycle-repeat').click());
      expect(screen.getByTestId('repeat').textContent).toBe('none');
    });

    it('setRepeatMode で直接モードを指定でき、即座に反映・永続化される（設定画面からの変更を想定）', () => {
      renderProviders();
      expect(screen.getByTestId('repeat').textContent).toBe('none');
      act(() => screen.getByText('set-repeat-one').click());
      expect(screen.getByTestId('repeat').textContent).toBe('one');
      expect(localStorage.getItem('ta:audio:repeatMode')).toBe('one');
    });

    it('1曲リピート: ended で前進せず同一トラックを頭出し再生する', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('cycle-repeat').click());
      act(() => screen.getByText('cycle-repeat').click()); // one
      act(() => audioEl!.dispatchEvent(new Event('ended')));
      expect(screen.getByTestId('current').textContent).toBe('1:0');
      expect(audioEl!.currentTime).toBe(0);
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    });

    it('キューリピート: 末尾の ended で先頭へ戻って自動再生する', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('play-at-1').click());
      act(() => screen.getByText('cycle-repeat').click()); // all
      act(() => audioEl!.dispatchEvent(new Event('ended')));
      expect(screen.getByTestId('current').textContent).toBe('1:0');
      expect(audioEl!.autoplay).toBe(true);
    });

    it('キューリピート: キュー1件なら頭出し再生する', () => {
      renderProviders();
      act(() => screen.getByText('play-c2').click());
      act(() => screen.getByText('cycle-repeat').click()); // all
      act(() => audioEl!.dispatchEvent(new Event('ended')));
      expect(screen.getByTestId('current').textContent).toBe('2:0');
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    });
  });

  describe('ended（トラック前進）', () => {
    it('ended で isFinished を保存し次トラックへ自動前進する', async () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => audioEl!.dispatchEvent(new Event('ended')));
      await waitFor(() =>
        expect(mockPutProgress).toHaveBeenCalledWith(1, 60000, { fileIndex: 0, isFinished: true })
      );
      expect(screen.getByTestId('current').textContent).toBe('1:1');
      expect(audioEl!.src).toContain('fileIndex=1');
    });

    it('キュー末尾の ended では前進しない', async () => {
      renderProviders();
      act(() => screen.getByText('play-c2').click());
      act(() => audioEl!.dispatchEvent(new Event('ended')));
      await waitFor(() =>
        expect(mockPutProgress).toHaveBeenCalledWith(2, 60000, { fileIndex: 0, isFinished: true })
      );
      expect(screen.getByTestId('current').textContent).toBe('2:0');
    });
  });

  describe('error（スキップ + ループガード）', () => {
    it('デコード不能トラックは自動スキップされる', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => audioEl!.dispatchEvent(new Event('error')));
      expect(screen.getByTestId('current').textContent).toBe('1:1');
    });

    it('全トラック失敗で停止し trackError を表示する（無限ループ防止）', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => audioEl!.dispatchEvent(new Event('error')));
      act(() => audioEl!.dispatchEvent(new Event('error')));
      expect(screen.getByTestId('track-error').textContent).not.toBe('none');
      // 2連続失敗 = キュー長 → これ以上前進しない
      expect(screen.getByTestId('current').textContent).toBe('1:1');
    });
  });

  describe('削除された作品の自動終了', () => {
    it('再生エラーが 404 なら当該作品のトラックがキューから消える（ミニプレイヤー終了）', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => audioEl!.dispatchEvent(new Event('error')));
      await waitFor(() => expect(screen.getByTestId('queue-len').textContent).toBe('0'));
      // currentItem が null になることでミニプレイヤーが非表示になる
      expect(screen.getByTestId('current').textContent).toBe('none');
    });

    it('通信断ではキューを保持し従来どおりスキップするだけ', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => audioEl!.dispatchEvent(new Event('error')));
      await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('1:1'));
      expect(screen.getByTestId('queue-len').textContent).toBe('2');
    });

    it('混在キューでは削除された作品のトラックだけ消えて再生が続く', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('enqueue-c2').click());
      act(() => audioEl!.dispatchEvent(new Event('error')));
      await waitFor(() => expect(screen.getByTestId('queue-len').textContent).toBe('1'));
      expect(screen.getByTestId('current').textContent).toBe('2:0');
    });

    it('削除通知を受けたら再生中でも即座にキューから消える', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => notifyContentsDeleted([1], { permanent: false }));
      expect(screen.getByTestId('queue-len').textContent).toBe('0');
      expect(screen.getByTestId('current').textContent).toBe('none');
    });

    it('削除通知が無関係の作品なら何も変わらない', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => notifyContentsDeleted([99], { permanent: false }));
      expect(screen.getByTestId('queue-len').textContent).toBe('2');
      expect(screen.getByTestId('current').textContent).toBe('1:0');
    });
  });

  describe('video との関係', () => {
    it('キュー由来でない動画セッション開始で音声が一時停止する', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('open-video').click());
      expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    });

    it('キュー由来でない動画は音声の play イベントで閉じる', () => {
      // 動画セッションは viewer ルート上でのみ生存する（route-invariant effect）
      renderProviders('/contents/9/view');
      act(() => screen.getByText('open-video').click());
      expect(screen.getByTestId('video-session').textContent).toBe('9');
      act(() => screen.getByText('play-c1').click());
      act(() => audioEl!.dispatchEvent(new Event('play')));
      expect(screen.getByTestId('video-session').textContent).toBe('none');
    });

    /**
     * 1本のキューが audio→video→audio と前進するとき、次の音声が鳴った瞬間に
     * 自分で開いた動画セッションを閉じてしまうと、戻ったときに開き直しになり
     * 再生位置も画質も失われる。キュー駆動中は畳まない。
     */
    it('キュー由来の動画セッションは音声が鳴っても閉じない', () => {
      renderProviders('/contents/9/view');
      act(() => screen.getByText('open-video-queue-9').click());
      act(() => screen.getByText('play-c1').click());
      act(() => audioEl!.dispatchEvent(new Event('play')));
      expect(screen.getByTestId('video-session').textContent).toBe('9');
    });

    // 閉じない代わりに「装置の所有権」を移す。両方から音が出ては困る
    it('キュー由来でも音声へ切り替われば動画要素は止まる', () => {
      renderProviders('/contents/9/view');
      act(() => screen.getByText('open-video-queue-9').click());
      (HTMLMediaElement.prototype.pause as ReturnType<typeof vi.fn>).mockClear();
      act(() => screen.getByText('play-c1').click());
      expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    });

    // MediaSession の所有権（動画優先・ハンドラが動画要素に効く）は
    // MediaSessionBridge.test.tsx が担当する
  });

  describe('動画をキューで鳴らす', () => {
    const videoEl = () => document.querySelector('video') as HTMLVideoElement;

    it('動画項目へ前進しても <audio> には触らない', () => {
      renderProviders();
      act(() => screen.getByText('play-audio-then-video').click());
      const before = audioEl!.src;
      act(() => screen.getByText('next').click());

      expect(screen.getByTestId('current').textContent).toBe('2:0');
      // 音声エンドポイントを叩くと動画作品は 404 → その作品がキューから消える
      expect(audioEl!.src).toBe(before);
    });

    it('ビューアー外ではキューが動画セッションを直接開く', () => {
      renderProviders();
      act(() => screen.getByText('play-video-then-audio').click());
      expect(screen.getByTestId('video-session').textContent).toBe('2');
    });

    /**
     * 追従は kind 非依存（D6）。音声だけ据え置くと「前の作品の画面で別の作品が鳴っている」
     * 状態になる。開くのは遷移先のビューアーなので、ここではセッションを開かない。
     */
    it('再生中アイテムのビューアーに居るなら次の作品のビューアーへ置換遷移する', () => {
      renderProviders('/contents/1/view');
      act(() => screen.getByText('play-audio-then-video').click());
      act(() => screen.getByText('next').click());

      expect(screen.getByTestId('here').textContent).toBe('/contents/2/view?file=0&restart=1');
      expect(screen.getByTestId('video-session').textContent).toBe('none');
    });

    /**
     * 動画ビューアーのセッションは URL（?file=）から開かれる。URL が動かないとキューだけ
     * 次のファイルへ進んで何も鳴らないまま止まる（実機で踏んだ）。
     */
    it('同一作品内のファイル送りでもビューアーの URL を追わせる', () => {
      renderProviders('/contents/2/view');
      act(() => screen.getByText('open-video-queue-2').click());
      act(() => screen.getByText('play-video2-files').click());
      act(() => screen.getByText('next').click());

      expect(screen.getByTestId('here').textContent).toBe('/contents/2/view?file=1&restart=1');
    });

    it('ビューアー以外を見ているときは現在地を動かさない', () => {
      renderProviders('/contents');
      act(() => screen.getByText('play-audio-then-video').click());
      act(() => screen.getByText('next').click());

      expect(screen.getByTestId('here').textContent).toBe('/contents');
    });

    it('動画の ended でキューが前進する', () => {
      renderProviders();
      act(() => screen.getByText('play-video-then-audio').click());
      act(() => videoEl().dispatchEvent(new Event('ended')));

      expect(screen.getByTestId('current').textContent).toBe('3:0');
    });

    // 単発視聴（ビューアーで開いた動画）の ended で、前に聴いていた列が勝手に再開しては困る
    it('キュー由来でない動画の ended ではキューを動かさない', () => {
      renderProviders('/contents/9/view');
      act(() => screen.getByText('play-c1').click());
      act(() => screen.getByText('open-video').click());
      act(() => videoEl().dispatchEvent(new Event('ended')));

      expect(screen.getByTestId('current').textContent).toBe('1:0');
    });

    /**
     * 音だけで流し切った動画は「見終わった」ではない（D12）。一度 true を書くと
     * UI から戻す手段が無い。
     */
    it('ビューアー外で流し切っても視聴済みにしない', () => {
      renderProviders();
      act(() => screen.getByText('play-video-then-audio').click());
      mockPutProgress.mockClear();
      act(() => videoEl().dispatchEvent(new Event('ended')));

      expect(mockPutProgress).toHaveBeenCalledWith(2, 60000, { fileIndex: 0 });
    });

    it('そのビューアーに滞在して見終わったら視聴済みにする', () => {
      renderProviders('/contents/2/view');
      act(() => screen.getByText('open-video-queue-2').click());
      act(() => screen.getByText('play-video-then-audio').click());
      mockPutProgress.mockClear();
      act(() => videoEl().dispatchEvent(new Event('ended')));

      expect(mockPutProgress).toHaveBeenCalledWith(2, 60000, { fileIndex: 0, isFinished: true });
    });

    // 音声はミニプレイヤーで聴き切るのが常態なので、従来どおり視聴済みにする
    it('音声はビューアー外で流し切っても視聴済みにする', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      mockPutProgress.mockClear();
      act(() => audioEl!.dispatchEvent(new Event('ended')));

      expect(mockPutProgress).toHaveBeenCalledWith(1, 60000, { fileIndex: 0, isFinished: true });
    });

    /**
     * ビューアー側の生存条件は queueDriven を除外してあるので、畳むのはキューの責任。
     * 「次がある」はリピートを数えない素の次要素（D7）。
     */
    it('ビューアーを出た時、次が無ければキュー駆動セッションを畳む', () => {
      renderProviders('/contents/9/view');
      act(() => screen.getByText('open-video-queue-9').click());
      act(() => screen.getByText('play-video9-only').click());
      expect(screen.getByTestId('video-session').textContent).toBe('9');

      act(() => screen.getByText('nav:/contents').click());

      expect(screen.getByTestId('video-session').textContent).toBe('none');
    });

    it('離脱時の挙動が「音声のみで続ける」なら、次が無くてもビューアーを出て畳まない', () => {
      localStorage.setItem('ta:video:leaveBehavior', 'audio');
      renderProviders('/contents/9/view');
      act(() => screen.getByText('open-video-queue-9').click());
      act(() => screen.getByText('play-video9-only').click());

      act(() => screen.getByText('nav:/contents').click());

      expect(screen.getByTestId('video-session').textContent).toBe('9');
    });

    it('音声のみの印（バックグラウンド再生ボタン）が付いていれば、次が無くても畳まない', () => {
      renderProviders('/contents/9/view');
      act(() => screen.getByText('open-video-queue-9').click());
      act(() => screen.getByText('play-video9-only').click());

      act(() => {
        screen.getByText('continue-audio-only').click();
        screen.getByText('nav:/contents').click();
      });

      expect(screen.getByTestId('video-session').textContent).toBe('9');
    });

    it('ビューアーを出ても次があるうちは畳まない', () => {
      renderProviders('/contents/9/view');
      act(() => screen.getByText('open-video-queue-9').click());
      act(() => screen.getByText('play-video9-then-audio').click());

      act(() => screen.getByText('nav:/contents').click());

      expect(screen.getByTestId('video-session').textContent).toBe('9');
    });

    /**
     * 1本の失敗で列全体が止まると「続けて再生」が成立しない。
     * 単発視聴のエラーは従来どおりビューアー側の表示に委ねる（別のテストで固定）。
     */
    it('再生記述子が取れない動画は飛ばして次へ進む', async () => {
      mockGetPlayback.mockRejectedValue(new Error('404'));
      renderProviders();
      act(() => screen.getByText('play-video-then-audio').click());

      await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('3:0'));
    });

    // 全件が再生できないキューで無限に前進し続けないためのループガード
    it('全部失敗したら止まる', async () => {
      mockGetPlayback.mockRejectedValue(new Error('404'));
      renderProviders();
      act(() => screen.getByText('play-video9-only').click());

      await waitFor(() => expect(screen.getByTestId('track-error').textContent).not.toBe('none'));
      expect(screen.getByTestId('current').textContent).toBe('9:0');
    });

    /**
     * リピートを数えると repeatMode='all' の利用者だけ離脱時の挙動（leaveBehavior='stop'）が
     * 効かなくなる。「次がある」は素の次要素で判定する（D7）。
     */
    it("repeatMode='all' でもビューアー離脱で畳む", () => {
      renderProviders('/contents/9/view');
      act(() => screen.getByText('cycle-repeat').click());
      expect(screen.getByTestId('repeat').textContent).toBe('all');
      act(() => screen.getByText('open-video-queue-9').click());
      act(() => screen.getByText('play-video9-only').click());

      act(() => screen.getByText('nav:/contents').click());

      expect(screen.getByTestId('video-session').textContent).toBe('none');
    });

    /**
     * `<audio>` の currentTime はキューが動画へ進んでも前の曲の位置のまま残る。
     * 作品 id だけ動画のものへ差し替わると、その位置が動画作品の進捗として保存される
     * （19秒の動画に 132 秒が記録された）。動画側の進捗は `<video>` が持つ。
     */
    it('動画項目に進んだら音声側は進捗を書かない', () => {
      renderProviders();
      act(() => screen.getByText('play-audio-then-video').click());
      // 音声トラックの途中まで再生した状態を作る
      Object.defineProperty(audioEl!, 'currentTime', { value: 132, configurable: true });
      act(() => screen.getByText('next').click());
      mockPutProgress.mockClear();

      act(() => audioEl!.dispatchEvent(new Event('pause')));

      expect(mockPutProgress).not.toHaveBeenCalled();
    });

    // 音声のときは従来どおり保存する（上のガードが効きすぎていないこと）
    it('音声項目なら音声側が進捗を書く', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      Object.defineProperty(audioEl!, 'currentTime', { value: 42, configurable: true });
      mockPutProgress.mockClear();

      act(() => audioEl!.dispatchEvent(new Event('pause')));

      expect(mockPutProgress).toHaveBeenCalledWith(
        1,
        42000,
        expect.objectContaining({ fileIndex: 0 })
      );
    });

    it('キューを空にするとキュー駆動セッションも畳む', () => {
      renderProviders();
      act(() => screen.getByText('play-video-then-audio').click());
      expect(screen.getByTestId('video-session').textContent).toBe('2');

      act(() => screen.getByText('clear').click());

      expect(screen.getByTestId('video-session').textContent).toBe('none');
    });
  });

  describe('sessionStorage 永続化', () => {
    it('キュー操作のたびに保存される', () => {
      renderProviders();
      act(() => screen.getByText('play-c1').click());
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY)!);
      expect(saved.queue.length).toBe(2);
      expect(saved.currentIndex).toBe(0);
    });

    it('マウント時に復元されるが自動再生はしない', () => {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ queue: [item(5, 0)], currentIndex: 0 }));
      renderProviders();
      expect(screen.getByTestId('queue-len').textContent).toBe('1');
      expect(screen.getByTestId('current').textContent).toBe('5:0');
      expect(audioEl!.src).toContain('/api/contents/5/audio/file');
      expect(audioEl!.autoplay).toBe(false);
      expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    });

    /**
     * 復元で動画項目が現在アイテムになると、キューがビューアー外でセッションを開く。
     * openSession の autoplay 既定は true なので、そのまま渡すと**タブを開き直した
     * だけで動画が鳴り出す**（音声側と同じ「復元では鳴らさない」契約を破る）。
     */
    it('復元した動画項目でセッションは開くが自動再生はしない', () => {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ queue: [videoItem(5, 0)], currentIndex: 0 })
      );
      renderProviders();
      const v = document.querySelector('video') as HTMLVideoElement;
      expect(screen.getByTestId('video-session').textContent).toBe('5');
      expect(v.autoplay).toBe(false);
    });
  });

  describe('自動再開設定の変更中に viewer が開いていても playContent が再実行されない', () => {
    // OrchestratorHost の外（モジュールスコープ）で固定する。コンポーネント内で作ると
    // 毎レンダー新規オブジェクトになり、orchestrator のマウント effect の依存（content）が
    // 常に変化して無限ループになる
    const orchestratorContent = createMockContentDetail({
      id: 9,
      title: 'アルバム9',
      contentTypeId: 'audio',
      files: [{ fileIndex: 0, fileName: '01.mp3', length: 60000, fileSize: null }]
    });

    function OrchestratorHost() {
      useAudioViewerOrchestrator(orchestratorContent);
      return null;
    }

    function ResumeToggle() {
      const { setResumeEnabled } = useAudioResumeEnabled();
      return <button onClick={() => setResumeEnabled(false)}>toggle-resume-off</button>;
    }

    it('viewer マウント中（曲は停止中=jsdom既定 paused）に自動再開設定を変えても同じ曲へ再度サーバ進捗を取りに行かない', async () => {
      render(
        <MemoryRouter initialEntries={['/contents/9/view']}>
          <PersistentVideoProvider>
            <PersistentAudioProvider>
              <OrchestratorHost />
              <ResumeToggle />
            </PersistentAudioProvider>
          </PersistentVideoProvider>
        </MemoryRouter>
      );
      await waitFor(() => expect(mockGetProgress).toHaveBeenCalledTimes(1));
      act(() => screen.getByText('toggle-resume-off').click());
      // 曲は再生開始されていない（jsdom の paused は既定 true）ため、
      // playContent の identity が変わって再実行されると getProgress が再度呼ばれてしまう
      expect(mockGetProgress).toHaveBeenCalledTimes(1);
    });
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { BookmarkListPlaybackLayer } from './BookmarkListPlaybackLayer';
import {
  VideoSessionContext,
  type VideoSessionContextValue
} from '../../contexts/PersistentVideoContext';
import {
  resetBookmarkListPlaybackForTest,
  startPlayback,
  getBookmarkListPlaybackSnapshot
} from '../../utils/bookmarkListPlaybackStore';
import { resetBookmarkListPlaybackSettingForTest } from '../../utils/bookmarkListPlaybackSettingStore';
import {
  resetViewerBarsVisibleForTest,
  usePublishViewerBarsVisible
} from '../../utils/viewerBarsVisibility';
import { isQueueAdvanceHeld, resetQueueAdvanceHoldForTest } from '../../contexts/queueAdvanceHold';
import type { PlaybackStep } from '../../utils/bookmarkListPlayback';
import type { BookmarkListPlaybackSetting } from '../../types/bookmarkListPlaybackSetting';

const navigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('../../services/api', () => ({
  api: { getBookmarkListPlaybackSetting: vi.fn(), putBookmarkListPlaybackSetting: vi.fn() }
}));
const { api } = await import('../../services/api');
const getSetting = vi.mocked(api.getBookmarkListPlaybackSetting);

const SETTING: BookmarkListPlaybackSetting = {
  point: 'manual',
  pointSeconds: 10,
  page: 'manual',
  pageSeconds: 10,
  keepPlaying: false,
  keepProgress: true
};

const page = (id: number, contentId: number): PlaybackStep => ({
  bookmarkId: id,
  contentId,
  kind: 'image',
  marker: 'page',
  fileIndex: 0,
  startMs: id,
  endMs: null,
  url: `/contents/${contentId}/view?page=${id}`,
  title: `漫画${contentId}`,
  positionLabel: `p.${id}`
});

function start() {
  act(() => {
    startPlayback({
      listId: 1,
      listName: 'お気に入り',
      filter: 'all',
      steps: [page(3, 1), page(8, 2)]
    });
  });
}

describe('BookmarkListPlaybackLayer', () => {
  beforeEach(() => {
    resetBookmarkListPlaybackForTest();
    resetBookmarkListPlaybackSettingForTest();
    resetViewerBarsVisibleForTest();
    resetQueueAdvanceHoldForTest();
    navigate.mockClear();
    getSetting.mockResolvedValue(SETTING);
    window.history.replaceState(null, '', '/contents/1/view?page=3');
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('連続再生していなければ何も出さず、設定も取りに行かない', () => {
    render(<BookmarkListPlaybackLayer contentId={1} />);
    expect(screen.queryByRole('region', { name: '連続再生' })).toBeNull();
    expect(getSetting).not.toHaveBeenCalled();
  });

  it('連続再生中は帯を出し、次へで次の項目の URL へ置き換えて移る', async () => {
    start();
    render(<BookmarkListPlaybackLayer contentId={1} />);
    expect(screen.getByRole('region', { name: '連続再生' })).toHaveTextContent('お気に入り');
    act(() => screen.getByRole('button', { name: '次の項目' }).click());
    expect(navigate).toHaveBeenCalledWith('/contents/2/view?page=8', { replace: true });
  });

  it('終えるで帯が消える', () => {
    start();
    render(<BookmarkListPlaybackLayer contentId={1} />);
    act(() => screen.getByRole('button', { name: '連続再生を終える' }).click());
    expect(screen.queryByRole('region', { name: '連続再生' })).toBeNull();
  });

  it('画像は「秒数で次へ」なら設定の秒数で次の項目へ進む（既定の「次へを待つ」では進まない）', async () => {
    vi.useFakeTimers();
    getSetting.mockResolvedValue({ ...SETTING, page: 'seconds', pageSeconds: 5 });
    start();
    render(<BookmarkListPlaybackLayer contentId={1} />);
    await act(async () => {
      await Promise.resolve();
    });
    act(() => vi.advanceTimersByTime(4999));
    expect(navigate).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(navigate).toHaveBeenCalledWith('/contents/2/view?page=8', { replace: true });
  });

  it('既定（次へを待つ）では時間が経っても進まない', async () => {
    vi.useFakeTimers();
    start();
    render(<BookmarkListPlaybackLayer contentId={1} />);
    await act(async () => {
      await Promise.resolve();
    });
    act(() => vi.advanceTimersByTime(60_000));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('ビューアーを離れてアンマウントされたら連続再生を終える', () => {
    vi.useFakeTimers();
    start();
    const { unmount } = render(<BookmarkListPlaybackLayer contentId={1} />);
    window.history.replaceState(null, '', '/bookmark-lists/1');
    unmount();
    act(() => vi.runAllTimers());
    expect(getBookmarkListPlaybackSnapshot()).toBeNull();
  });

  it('アンマウントされてもビューアーのままなら終えない（StrictMode の擬似アンマウント）', () => {
    vi.useFakeTimers();
    start();
    const { unmount } = render(<BookmarkListPlaybackLayer contentId={1} />);
    unmount();
    act(() => vi.runAllTimers());
    expect(getBookmarkListPlaybackSnapshot()).not.toBeNull();
  });

  it('画像の手順へ移ったら、設定が届いた後に、裏で鳴り続ける永続の動画を一時停止する', async () => {
    const video = document.createElement('video');
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});
    // 層が使うのは videoRef だけなので、その形だけを Provider に渡す
    const value = { videoRef: { current: video } } as unknown as VideoSessionContextValue;
    start();
    render(
      <VideoSessionContext.Provider value={value}>
        <BookmarkListPlaybackLayer contentId={1} />
      </VideoSessionContext.Provider>
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(pause).toHaveBeenCalled();
  });

  it('ビューアーがバーを隠すと帯も隠れ、出すと戻る', () => {
    start();
    function Viewer({ bars }: { bars: boolean }) {
      usePublishViewerBarsVisible(bars);
      return <BookmarkListPlaybackLayer contentId={1} />;
    }
    const { rerender } = render(<Viewer bars={false} />);
    expect(screen.getByRole('region', { name: '連続再生' })).toHaveClass('opacity-0');
    rerender(<Viewer bars />);
    expect(screen.getByRole('region', { name: '連続再生' })).not.toHaveClass('opacity-0');
  });

  it('音声の手順の間はキューの前進の門を閉じ、アンマウントで開ける', () => {
    const audio: PlaybackStep = { ...page(5, 3), kind: 'audio', marker: 'track' };
    act(() => {
      startPlayback({ listId: 1, listName: 'L', filter: 'all', steps: [audio, page(8, 2)] });
    });
    const { unmount } = render(<BookmarkListPlaybackLayer contentId={3} />);
    expect(isQueueAdvanceHeld()).toBe(true);
    unmount();
    expect(isQueueAdvanceHeld()).toBe(false);
  });

  it('画像の手順では門を閉じない', () => {
    start();
    render(<BookmarkListPlaybackLayer contentId={1} />);
    expect(isQueueAdvanceHeld()).toBe(false);
  });

  it('「止めずに鳴らし続ける」設定なら、画像の手順へ移っても動画を止めない', async () => {
    getSetting.mockResolvedValue({ ...SETTING, keepPlaying: true });
    const video = document.createElement('video');
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});
    const value = { videoRef: { current: video } } as unknown as VideoSessionContextValue;
    start();
    render(
      <VideoSessionContext.Provider value={value}>
        <BookmarkListPlaybackLayer contentId={1} />
      </VideoSessionContext.Provider>
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(pause).not.toHaveBeenCalled();
  });

  it('流し続ける設定で次が画像なら、音声の手順でもキューの前進の門は開けておく', async () => {
    getSetting.mockResolvedValue({ ...SETTING, keepPlaying: true });
    const audio: PlaybackStep = { ...page(5, 3), kind: 'audio', marker: 'track' };
    act(() => {
      startPlayback({ listId: 1, listName: 'L', filter: 'all', steps: [audio, page(8, 2)] });
    });
    render(<BookmarkListPlaybackLayer contentId={3} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(isQueueAdvanceHeld()).toBe(false);
  });
});

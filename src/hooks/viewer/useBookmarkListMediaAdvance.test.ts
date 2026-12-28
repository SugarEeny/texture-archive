import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useBookmarkListMediaAdvance } from './useBookmarkListMediaAdvance';
import {
  resetBookmarkListPlaybackForTest,
  startPlayback
} from '../../utils/bookmarkListPlaybackStore';
import {
  ensureBookmarkListPlaybackSettingLoaded,
  resetBookmarkListPlaybackSettingForTest
} from '../../utils/bookmarkListPlaybackSettingStore';
import type { PlaybackStep } from '../../utils/bookmarkListPlayback';

const navigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('../../services/api', () => ({
  api: { getBookmarkListPlaybackSetting: vi.fn(), putBookmarkListPlaybackSetting: vi.fn() }
}));
const { api } = await import('../../services/api');

// 区間 1.0〜3.0 秒（作品 5 のファイル 1）→ 次は作品 6
const range: PlaybackStep = {
  bookmarkId: 1,
  contentId: 5,
  kind: 'audio',
  marker: 'range',
  fileIndex: 1,
  startMs: 1000,
  endMs: 3000,
  url: '/contents/5/view?file=1&t=1000&seek=1',
  title: '曲集',
  positionLabel: ''
};
const following: PlaybackStep = { ...range, bookmarkId: 2, contentId: 6, url: '/contents/6/view' };

function media() {
  const el = document.createElement('audio');
  let t = 1;
  Object.defineProperty(el, 'currentTime', { get: () => t, set: (v: number) => (t = v) });
  const at = (v: number) => {
    t = v;
    el.dispatchEvent(new Event('timeupdate'));
  };
  return { el, at };
}

function setup(contentId: number | null, fileIndex: number, steps = [range, following]) {
  const m = media();
  act(() => {
    startPlayback({ listId: 1, listName: 'L', filter: 'all', steps });
  });
  renderHook(() =>
    useBookmarkListMediaAdvance({
      mediaRef: { current: m.el },
      contentId,
      fileIndex,
      loopActive: false
    })
  );
  return m;
}

describe('useBookmarkListMediaAdvance', () => {
  beforeEach(() => {
    resetBookmarkListPlaybackForTest();
    resetBookmarkListPlaybackSettingForTest();
    navigate.mockClear();
  });

  it('手順の作品・ファイルが鳴っていて区間の終わりを越えたら、次の項目へ置き換えて移る', () => {
    const m = setup(5, 1);
    act(() => m.at(2.9));
    expect(navigate).not.toHaveBeenCalled();
    act(() => m.at(3.05));
    expect(navigate).toHaveBeenCalledWith('/contents/6/view', { replace: true });
  });

  it('別のファイルが鳴っている間（遷移直後に前の曲が残っている等）は送らない', () => {
    const m = setup(5, 0);
    act(() => m.at(2.9));
    act(() => m.at(3.05));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('別の作品が鳴っている間は送らない', () => {
    const m = setup(7, 1);
    act(() => m.at(2.9));
    act(() => m.at(3.05));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('最後の項目の区間の終わりでは一時停止して終える（先へ流し続けない）', () => {
    const m = setup(5, 1, [range]);
    const pause = vi.spyOn(m.el, 'pause').mockImplementation(() => {});
    act(() => m.at(2.9));
    act(() => m.at(3.05));
    expect(pause).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('途中の項目では止めずに次へ移る', () => {
    const m = setup(5, 1);
    const pause = vi.spyOn(m.el, 'pause').mockImplementation(() => {});
    act(() => m.at(2.9));
    act(() => m.at(3.05));
    expect(pause).not.toHaveBeenCalled();
  });

  it('「止めずに鳴らし続ける」設定なら、最後の項目の終わりでも一時停止しない', async () => {
    vi.mocked(api.getBookmarkListPlaybackSetting).mockResolvedValue({
      point: 'manual',
      pointSeconds: 10,
      page: 'manual',
      pageSeconds: 10,
      keepPlaying: true,
      keepProgress: true
    });
    await act(async () => {
      ensureBookmarkListPlaybackSettingLoaded();
    });
    const m = setup(5, 1, [range]);
    const pause = vi.spyOn(m.el, 'pause').mockImplementation(() => {});
    act(() => m.at(2.9));
    act(() => m.at(3.05));
    expect(pause).not.toHaveBeenCalled();
  });
});

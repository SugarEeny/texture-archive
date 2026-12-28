import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  useBookmarkListPlaybackSetting,
  useBookmarkListPlaybackSettingReadOnly,
  saveBookmarkListPlaybackSetting,
  invalidateBookmarkListPlaybackSetting,
  resetBookmarkListPlaybackSettingForTest
} from './bookmarkListPlaybackSettingStore';
import type { BookmarkListPlaybackSetting } from '../types/bookmarkListPlaybackSetting';

vi.mock('../services/api', () => ({
  api: { getBookmarkListPlaybackSetting: vi.fn(), putBookmarkListPlaybackSetting: vi.fn() }
}));

const { api } = await import('../services/api');
const getMock = vi.mocked(api.getBookmarkListPlaybackSetting);
const putMock = vi.mocked(api.putBookmarkListPlaybackSetting);

const DEFAULT: BookmarkListPlaybackSetting = {
  point: 'manual',
  pointSeconds: 10,
  page: 'manual',
  pageSeconds: 10,
  keepPlaying: false,
  keepProgress: true
};

beforeEach(() => {
  resetBookmarkListPlaybackSettingForTest();
  vi.clearAllMocks();
  getMock.mockResolvedValue(DEFAULT);
  putMock.mockImplementation(async (s) => s);
});

describe('bookmarkListPlaybackSettingStore', () => {
  it('useBookmarkListPlaybackSetting は取得を始めて値を返す', async () => {
    const { result } = renderHook(() => useBookmarkListPlaybackSetting());
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
  });

  it('読み取り専用フックは取得を始めず、未取得なら null', async () => {
    const { result } = renderHook(() => useBookmarkListPlaybackSettingReadOnly());
    await Promise.resolve();
    expect(getMock).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });

  it('保存は 全キーを送り、読み取り専用フックにも反映される', async () => {
    const { result } = renderHook(() => useBookmarkListPlaybackSettingReadOnly());
    const next: BookmarkListPlaybackSetting = {
      point: 'file-end',
      pointSeconds: 30,
      page: 'seconds',
      pageSeconds: 5,
      keepPlaying: true,
      keepProgress: false
    };
    await expect(saveBookmarkListPlaybackSetting(next)).resolves.toBe(true);
    expect(putMock).toHaveBeenCalledWith(next);
    expect(Object.keys(putMock.mock.calls[0][0]).sort()).toEqual([
      'keepPlaying',
      'keepProgress',
      'page',
      'pageSeconds',
      'point',
      'pointSeconds'
    ]);
    await waitFor(() => expect(result.current).toEqual(next));
  });

  it('保存に失敗したら元の値へ戻す', async () => {
    const { result } = renderHook(() => useBookmarkListPlaybackSetting());
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
    putMock.mockRejectedValueOnce(new Error('boom'));
    await expect(saveBookmarkListPlaybackSetting({ ...DEFAULT, pointSeconds: 30 })).resolves.toBe(
      false
    );
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
  });

  it('invalidate で捨てて取り直す', async () => {
    const { result } = renderHook(() => useBookmarkListPlaybackSetting());
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
    getMock.mockResolvedValue({ ...DEFAULT, pointSeconds: 14 });
    invalidateBookmarkListPlaybackSetting();
    await waitFor(() => expect(result.current?.pointSeconds).toBe(14));
  });
});

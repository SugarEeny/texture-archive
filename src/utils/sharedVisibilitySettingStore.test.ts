import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  useSharedVisibilitySetting,
  useSharedVisibilitySettingReadOnly,
  saveSharedVisibilitySetting,
  invalidateSharedVisibilitySetting,
  resetSharedVisibilitySettingForTest
} from './sharedVisibilitySettingStore';

vi.mock('../services/api', () => ({
  api: { getSharedVisibilitySetting: vi.fn(), putSharedVisibilitySetting: vi.fn() }
}));

const { api } = await import('../services/api');
const getMock = vi.mocked(api.getSharedVisibilitySetting);
const putMock = vi.mocked(api.putSharedVisibilitySetting);

const DEFAULT = { bookmarkLists: true, contentLists: true, playlists: true, dashboards: true };

beforeEach(() => {
  resetSharedVisibilitySettingForTest();
  vi.clearAllMocks();
  getMock.mockResolvedValue(DEFAULT);
  putMock.mockImplementation(async (s) => s);
});

describe('sharedVisibilitySettingStore', () => {
  it('取得を始めて値を返す（取得前は null）', async () => {
    const { result } = renderHook(() => useSharedVisibilitySetting());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
  });

  it('読み取り専用フックは取得を始めず、未取得なら null', async () => {
    const { result } = renderHook(() => useSharedVisibilitySettingReadOnly());
    await Promise.resolve();
    expect(getMock).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });

  it('取得に失敗したら既定（表示する）へ倒す', async () => {
    getMock.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useSharedVisibilitySetting());
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
  });

  it('保存すると読み取り専用フックにも反映される', async () => {
    const { result } = renderHook(() => useSharedVisibilitySettingReadOnly());
    await expect(
      saveSharedVisibilitySetting({
        bookmarkLists: false,
        contentLists: true,
        playlists: true,
        dashboards: true
      })
    ).resolves.toBe(true);
    expect(putMock).toHaveBeenCalledWith({
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
    await waitFor(() =>
      expect(result.current).toEqual({
        bookmarkLists: false,
        contentLists: true,
        playlists: true,
        dashboards: true
      })
    );
  });

  it('保存に失敗したら元の値へ戻す', async () => {
    const { result } = renderHook(() => useSharedVisibilitySetting());
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
    putMock.mockRejectedValueOnce(new Error('boom'));
    await expect(
      saveSharedVisibilitySetting({
        bookmarkLists: false,
        contentLists: true,
        playlists: true,
        dashboards: true
      })
    ).resolves.toBe(false);
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
  });

  it('invalidate（ユーザー切替）で捨てて取り直す', async () => {
    const { result } = renderHook(() => useSharedVisibilitySetting());
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
    getMock.mockResolvedValue({
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
    invalidateSharedVisibilitySetting();
    await waitFor(() =>
      expect(result.current).toEqual({
        bookmarkLists: false,
        contentLists: true,
        playlists: true,
        dashboards: true
      })
    );
  });
});

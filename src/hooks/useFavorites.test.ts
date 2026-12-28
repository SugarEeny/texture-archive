import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useFavorites } from './useFavorites';
import { resetFavoritesStoreForTest } from '../utils/favoritesStore';

vi.mock('../services/api', () => ({
  api: {
    getFavorites: vi.fn(),
    setFavorite: vi.fn()
  }
}));

vi.mock('../utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

const { api } = await import('../services/api');
const getMock = vi.mocked(api.getFavorites);
const setMock = vi.mocked(api.setFavorite);

beforeEach(() => {
  vi.clearAllMocks();
  resetFavoritesStoreForTest();
  getMock.mockResolvedValue({
    creator: [{ id: 1, favoritedAt: '2026-08-01T00:00:00.000Z' }],
    publisher: [{ id: 9, favoritedAt: '2026-08-02T00:00:00.000Z' }],
    series: []
  });
  setMock.mockResolvedValue(undefined);
});

describe('useFavorites', () => {
  it('マウント時に取得し、kind に対応する Map を返す', async () => {
    const { result } = renderHook(() => useFavorites('creator'));

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.favoritedAtById.get(1)).toBe(Date.parse('2026-08-01T00:00:00.000Z'));
    expect(result.current.favoritedAtById.has(9)).toBe(false);
  });

  it('取得前は空の Map を固定参照で返す', () => {
    const { result, rerender } = renderHook(() => useFavorites('creator'));
    const first = result.current.favoritedAtById;
    expect(first.size).toBe(0);
    expect(result.current.isLoaded).toBe(false);

    rerender();
    expect(result.current.favoritedAtById).toBe(first);
  });

  it('toggle でストアが更新され再レンダーされる', async () => {
    const { result } = renderHook(() => useFavorites('creator'));
    await waitFor(() => expect(result.current.isLoaded).toBe(true));

    await act(async () => {
      result.current.toggle(42, true);
    });

    expect(result.current.favoritedAtById.has(42)).toBe(true);
    expect(setMock).toHaveBeenCalledWith('creator', 42, true);
  });

  it('別 kind のフックとストアを共有する', async () => {
    const creator = renderHook(() => useFavorites('creator'));
    const publisher = renderHook(() => useFavorites('publisher'));

    await waitFor(() => expect(publisher.result.current.isLoaded).toBe(true));
    // 取得は dedup され、それぞれが自分の kind だけを見る
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(creator.result.current.favoritedAtById.has(1)).toBe(true);
    expect(publisher.result.current.favoritedAtById.has(9)).toBe(true);
  });
});

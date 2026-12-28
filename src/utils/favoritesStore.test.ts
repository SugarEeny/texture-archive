import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  subscribeFavorites,
  getFavorites,
  ensureFavoritesLoaded,
  toggleFavorite,
  invalidateFavorites,
  resetFavoritesStoreForTest
} from './favoritesStore';

vi.mock('../services/api', () => ({
  api: {
    getFavorites: vi.fn(),
    setFavorite: vi.fn()
  }
}));

vi.mock('./logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

const { api } = await import('../services/api');
const { logger } = await import('./logger');
const getMock = vi.mocked(api.getFavorites);
const setMock = vi.mocked(api.setFavorite);

const EMPTY_RESPONSE = { creator: [], publisher: [], series: [] };

beforeEach(() => {
  vi.clearAllMocks();
  resetFavoritesStoreForTest();
});

describe('favoritesStore', () => {
  it('取得前は null（「お気に入り0件」と区別する）', () => {
    expect(getFavorites()).toBeNull();
  });

  it('同時に呼んでも取得は1回だけ', async () => {
    getMock.mockResolvedValue(EMPTY_RESPONSE);

    await Promise.all([ensureFavoritesLoaded(), ensureFavoritesLoaded()]);

    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('取得済みなら再取得しない', async () => {
    getMock.mockResolvedValue(EMPTY_RESPONSE);

    await ensureFavoritesLoaded();
    await ensureFavoritesLoaded();

    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('レスポンスを kind ごとの Map（id → favoritedAt の epoch ms）にする', async () => {
    getMock.mockResolvedValue({
      creator: [{ id: 3, favoritedAt: '2026-08-01T00:00:00.000Z' }],
      publisher: [],
      series: [{ id: 7, favoritedAt: '2026-08-02T00:00:00.000Z' }]
    });

    await ensureFavoritesLoaded();

    const state = getFavorites()!;
    expect(state.creator.get(3)).toBe(Date.parse('2026-08-01T00:00:00.000Z'));
    expect(state.publisher.size).toBe(0);
    expect(state.series.get(7)).toBe(Date.parse('2026-08-02T00:00:00.000Z'));
  });

  it('取得に失敗しても例外を投げずログに残す', async () => {
    getMock.mockRejectedValue(new Error('boom'));

    await expect(ensureFavoritesLoaded()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalled();
    expect(getFavorites()).toBeNull();
  });

  it('取得に失敗した後は再取得できる（reject した Promise を残さない）', async () => {
    getMock.mockRejectedValueOnce(new Error('boom'));
    await ensureFavoritesLoaded();

    getMock.mockResolvedValue(EMPTY_RESPONSE);
    await ensureFavoritesLoaded();

    expect(getFavorites()).not.toBeNull();
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('登録は API 完了を待たずに反映される（楽観更新）', async () => {
    getMock.mockResolvedValue(EMPTY_RESPONSE);
    await ensureFavoritesLoaded();

    let resolveSet!: () => void;
    setMock.mockReturnValue(
      new Promise<void>((r) => {
        resolveSet = r;
      })
    );

    const promise = toggleFavorite('creator', 5, true);
    expect(getFavorites()!.creator.has(5)).toBe(true);

    resolveSet();
    await expect(promise).resolves.toBe(true);
    expect(setMock).toHaveBeenCalledWith('creator', 5, true);
  });

  it('API が失敗したら元の状態へ巻き戻す', async () => {
    getMock.mockResolvedValue({
      creator: [{ id: 5, favoritedAt: '2026-08-01T00:00:00.000Z' }],
      publisher: [],
      series: []
    });
    await ensureFavoritesLoaded();
    setMock.mockRejectedValue(new Error('boom'));

    await expect(toggleFavorite('creator', 5, false)).resolves.toBe(false);

    expect(getFavorites()!.creator.get(5)).toBe(Date.parse('2026-08-01T00:00:00.000Z'));
    expect(logger.error).toHaveBeenCalled();
  });

  it('解除すると Map から消える', async () => {
    getMock.mockResolvedValue({
      creator: [{ id: 5, favoritedAt: '2026-08-01T00:00:00.000Z' }],
      publisher: [],
      series: []
    });
    await ensureFavoritesLoaded();
    setMock.mockResolvedValue(undefined);

    await toggleFavorite('creator', 5, false);

    expect(getFavorites()!.creator.has(5)).toBe(false);
  });

  it('未取得のまま toggle しても落ちない（先に取得してから反映する）', async () => {
    getMock.mockResolvedValue(EMPTY_RESPONSE);
    setMock.mockResolvedValue(undefined);

    await toggleFavorite('creator', 5, true);

    expect(getFavorites()!.creator.has(5)).toBe(true);
  });

  it('更新のたびに state と該当 Map の参照が変わる（useSyncExternalStore 用）', async () => {
    getMock.mockResolvedValue(EMPTY_RESPONSE);
    await ensureFavoritesLoaded();
    setMock.mockResolvedValue(undefined);
    const before = getFavorites()!;

    await toggleFavorite('creator', 5, true);

    const after = getFavorites()!;
    expect(after).not.toBe(before);
    expect(after.creator).not.toBe(before.creator);
    // 触っていない kind は参照を維持してよい（再レンダー抑制のため）
    expect(after.publisher).toBe(before.publisher);
  });

  it('購読者に変更が通知される', async () => {
    getMock.mockResolvedValue(EMPTY_RESPONSE);
    const listener = vi.fn();
    const unsubscribe = subscribeFavorites(listener);

    await ensureFavoritesLoaded();
    expect(listener).toHaveBeenCalled();

    unsubscribe();
    listener.mockClear();
    setMock.mockResolvedValue(undefined);
    await toggleFavorite('creator', 5, true);
    expect(listener).not.toHaveBeenCalled();
  });

  it('invalidate すると未取得へ戻り、次回参照で取り直す', async () => {
    getMock.mockResolvedValue(EMPTY_RESPONSE);
    await ensureFavoritesLoaded();

    invalidateFavorites();

    expect(getFavorites()).toBeNull();
    await ensureFavoritesLoaded();
    expect(getMock).toHaveBeenCalledTimes(2);
  });
});

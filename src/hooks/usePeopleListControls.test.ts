import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { usePeopleListControls } from './usePeopleListControls';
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

const PEOPLE = [
  { id: 1, name: 'あおい', aliases: [], contentCount: 3, thumbnails: [] },
  { id: 2, name: 'いぶき', aliases: [], contentCount: 10, thumbnails: [] },
  { id: 3, name: 'うみ', aliases: [], contentCount: 1, thumbnails: [] }
];

beforeEach(() => {
  vi.clearAllMocks();
  resetFavoritesStoreForTest();
  // 1 を先に、2 を後にお気に入り登録した状態
  getMock.mockResolvedValue({
    creator: [
      { id: 1, favoritedAt: '2026-08-01T00:00:00.000Z' },
      { id: 2, favoritedAt: '2026-08-05T00:00:00.000Z' }
    ],
    publisher: [],
    series: []
  });
  setMock.mockResolvedValue(undefined);
});

const setup = () => renderHook(() => usePeopleListControls('creator', PEOPLE));

describe('usePeopleListControls', () => {
  it('お気に入り状態を各行にマージする', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.rows[0].isFavorite).toBe(true));

    expect(result.current.rows.map((r) => r.isFavorite)).toEqual([true, true, false]);
  });

  it('検索語で名前を絞り込む', async () => {
    const { result } = setup();

    act(() => result.current.setSearch('いぶ'));

    expect(result.current.rows.map((r) => r.id)).toEqual([2]);
  });

  it('ひらがなの検索語でカタカナの名前が当たる', async () => {
    const { result } = renderHook(() =>
      usePeopleListControls('creator', [
        { id: 9, name: 'アオイ', aliases: [], contentCount: 1, thumbnails: [] }
      ])
    );

    act(() => result.current.setSearch('あおい'));

    expect(result.current.rows.map((r) => r.id)).toEqual([9]);
  });

  it('お気に入りのみ ON で非お気に入りが落ちる', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.rows[0].isFavorite).toBe(true));

    act(() => result.current.setFavoriteOnly(true));

    expect(result.current.rows.map((r) => r.id)).toEqual([1, 2]);
  });

  it('favoriteOrder ソートでお気に入りが先頭・登録が新しい順・非お気に入りは末尾', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.rows[0].isFavorite).toBe(true));

    act(() => result.current.setSort('favoriteOrder', 'asc'));

    // 2 が後から登録されたので先頭。3 は未登録なので末尾
    expect(result.current.rows.map((r) => r.id)).toEqual([2, 1, 3]);
  });

  it('既定状態でだけスクロール位置キーを返す', async () => {
    const { result } = setup();
    expect(result.current.storageKey).toBe('people:creator');

    act(() => result.current.setSearch('あ'));
    expect(result.current.storageKey).toBeUndefined();

    act(() => result.current.setSearch(''));
    act(() => result.current.setFavoriteOnly(true));
    expect(result.current.storageKey).toBeUndefined();

    act(() => result.current.setFavoriteOnly(false));
    act(() => result.current.setSort('name', 'asc'));
    expect(result.current.storageKey).toBeUndefined();
  });

  it('onToggleFavorite でストアが更新される', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.rows[0].isFavorite).toBe(true));

    await act(async () => {
      result.current.onToggleFavorite(3, true);
    });

    expect(setMock).toHaveBeenCalledWith('creator', 3, true);
    expect(result.current.rows.find((r) => r.id === 3)?.isFavorite).toBe(true);
  });
});

describe('usePeopleListControls: 別名・読みでの絞り込み', () => {
  const PEOPLE_WITH_EXTRA = [
    {
      id: 1,
      name: '甲出版',
      nameReading: 'カナ',
      aliases: ['旧甲社'],
      contentCount: 1,
      thumbnails: []
    },
    { id: 2, name: '乙出版', nameReading: null, aliases: [], contentCount: 1, thumbnails: [] }
  ];

  it('別名にも当たる', () => {
    const { result } = renderHook(() => usePeopleListControls('publisher', PEOPLE_WITH_EXTRA));
    act(() => result.current.setSearch('旧甲'));

    expect(result.current.rows.map((r) => r.id)).toEqual([1]);
  });

  it('読みにもかなを区別せず当たる', () => {
    const { result } = renderHook(() => usePeopleListControls('publisher', PEOPLE_WITH_EXTRA));
    act(() => result.current.setSearch('かな'));

    expect(result.current.rows.map((r) => r.id)).toEqual([1]);
  });
});

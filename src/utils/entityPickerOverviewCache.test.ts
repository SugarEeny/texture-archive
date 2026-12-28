import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../services/api', () => ({
  api: {
    getCreatorOverview: vi.fn(),
    getPublisherOverview: vi.fn(),
    getSeriesOverview: vi.fn()
  }
}));

import { api } from '../services/api';
import type {
  CreatorOverviewItem,
  PublisherOverviewItem,
  SeriesOverviewItem
} from '../services/api';
import {
  fetchPickerOverview,
  resetEntityPickerOverviewCacheForTest
} from './entityPickerOverviewCache';

const CREATOR_OVERVIEW: CreatorOverviewItem[] = [
  {
    id: 1,
    name: '作者A',
    distinguishingText: null,
    iconPath: null,
    aliases: [],
    contentCount: 5,
    thumbnails: []
  }
];

const PUBLISHER_OVERVIEW: PublisherOverviewItem[] = [
  {
    id: 10,
    name: '出版社A',
    iconPath: null,
    nameReading: null,
    aliases: [],
    contentCount: 2,
    thumbnails: []
  }
];

const SERIES_OVERVIEW: SeriesOverviewItem[] = [
  { id: 100, name: 'シリーズA', aliases: [], contentCount: 3, thumbnails: [], imageUrl: null }
];

describe('entityPickerOverviewCache', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetEntityPickerOverviewCacheForTest();
    vi.mocked(api.getCreatorOverview).mockResolvedValue(CREATOR_OVERVIEW);
    vi.mocked(api.getPublisherOverview).mockResolvedValue(PUBLISHER_OVERVIEW);
    vi.mocked(api.getSeriesOverview).mockResolvedValue(SERIES_OVERVIEW);
  });

  it('同じ kind を並行して2回呼んでも fetch は1回だけで同じ値を返す', async () => {
    const [a, b] = await Promise.all([
      fetchPickerOverview('creator'),
      fetchPickerOverview('creator')
    ]);

    expect(api.getCreatorOverview).toHaveBeenCalledTimes(1);
    expect(a).toBe(CREATOR_OVERVIEW);
    expect(b).toBe(CREATOR_OVERVIEW);
  });

  it('時間差で2回呼んでも fetch は1回だけ（結果をキャッシュする）', async () => {
    const first = await fetchPickerOverview('creator');
    const second = await fetchPickerOverview('creator');

    expect(api.getCreatorOverview).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it('creator と publisher は別々にキャッシュされる', async () => {
    const creators = await fetchPickerOverview('creator');
    const publishers = await fetchPickerOverview('publisher');

    expect(api.getCreatorOverview).toHaveBeenCalledTimes(1);
    expect(api.getPublisherOverview).toHaveBeenCalledTimes(1);
    expect(creators).toBe(CREATOR_OVERVIEW);
    expect(publishers).toBe(PUBLISHER_OVERVIEW);
  });

  it('reject したらキャッシュを破棄し、次の呼び出しで再挑戦する', async () => {
    const err = new Error('クリエイター一覧の取得に失敗しました');
    vi.mocked(api.getCreatorOverview)
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce(CREATOR_OVERVIEW);

    await expect(fetchPickerOverview('creator')).rejects.toBe(err);
    // 破棄処理（別参照に付けた catch）のマイクロタスクを消化してから再挑戦する
    await new Promise((r) => setTimeout(r, 0));
    await expect(fetchPickerOverview('creator')).resolves.toBe(CREATOR_OVERVIEW);

    expect(api.getCreatorOverview).toHaveBeenCalledTimes(2);
  });

  it('reject した kind だけが破棄され、もう一方のキャッシュは残る', async () => {
    vi.mocked(api.getPublisherOverview).mockRejectedValueOnce(new Error('失敗'));

    await fetchPickerOverview('creator');
    await expect(fetchPickerOverview('publisher')).rejects.toThrow('失敗');
    await new Promise((r) => setTimeout(r, 0));
    await fetchPickerOverview('creator');

    expect(api.getCreatorOverview).toHaveBeenCalledTimes(1);
  });

  it('series は getSeriesOverview を叩き、人物側とは別にキャッシュされる', async () => {
    const series = await fetchPickerOverview('series');
    await fetchPickerOverview('series');
    await fetchPickerOverview('creator');

    expect(api.getSeriesOverview).toHaveBeenCalledTimes(1);
    expect(api.getCreatorOverview).toHaveBeenCalledTimes(1);
    expect(series).toBe(SERIES_OVERVIEW);
  });

  it('resetEntityPickerOverviewCacheForTest でキャッシュが初期化される', async () => {
    await fetchPickerOverview('creator');
    expect(api.getCreatorOverview).toHaveBeenCalledTimes(1);

    resetEntityPickerOverviewCacheForTest();
    await fetchPickerOverview('creator');

    expect(api.getCreatorOverview).toHaveBeenCalledTimes(2);
  });
});

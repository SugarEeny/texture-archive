import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePeopleOverview } from './usePeopleOverview';
import { api } from '../services/api';
import type { CreatorOverviewItem, PublisherOverviewItem } from '../services/api';

vi.mock('../services/api');

const mockCreators: CreatorOverviewItem[] = [
  {
    id: 1,
    name: 'ゆうき',
    distinguishingText: null,
    iconPath: null,
    aliases: [],
    contentCount: 3,
    thumbnails: []
  }
];
const mockPublishers: PublisherOverviewItem[] = [
  {
    id: 1,
    name: 'サンプル出版A',
    iconPath: null,
    nameReading: null,
    aliases: [],
    contentCount: 5,
    thumbnails: []
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getCreatorOverview).mockResolvedValue(mockCreators);
  vi.mocked(api.getPublisherOverview).mockResolvedValue(mockPublishers);
});

describe('usePeopleOverview', () => {
  it('初期状態は people=[] isLoading=true', async () => {
    const { result } = renderHook(() => usePeopleOverview('creator'));
    expect(result.current.people).toEqual([]);
    expect(result.current.isLoading).toBe(true);
    await act(async () => {});
  });

  it("kind='creator' のとき getCreatorOverview を呼び people を返す", async () => {
    const { result } = renderHook(() => usePeopleOverview('creator'));
    await act(async () => {});
    expect(api.getCreatorOverview).toHaveBeenCalled();
    expect(api.getPublisherOverview).not.toHaveBeenCalled();
    expect(result.current.people).toEqual(mockCreators);
  });

  it("kind='publisher' のとき getPublisherOverview を呼び people を返す", async () => {
    const { result } = renderHook(() => usePeopleOverview('publisher'));
    await act(async () => {});
    expect(api.getPublisherOverview).toHaveBeenCalled();
    expect(api.getCreatorOverview).not.toHaveBeenCalled();
    expect(result.current.people).toEqual(mockPublishers);
  });

  it('refresh で再取得される', async () => {
    const { result } = renderHook(() => usePeopleOverview('creator'));
    await act(async () => {});
    await act(async () => {
      await result.current.refresh();
    });
    expect(api.getCreatorOverview).toHaveBeenCalledTimes(2);
  });
});

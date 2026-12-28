import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSeries } from './useSeries';
import { api } from '../services/api';
import type { SeriesWithUsage } from '../services/api';

vi.mock('../services/api');

const mockSeries: SeriesWithUsage[] = [
  { id: 1, title: 'シリーズA', usageCount: 3, aliases: [] },
  { id: 2, title: 'シリーズB', usageCount: 0, aliases: [] }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getSeries).mockResolvedValue(mockSeries);
  vi.mocked(api.createSeries).mockResolvedValue({
    id: 3,
    title: '新シリーズ',
    usageCount: 0,
    aliases: []
  });
  vi.mocked(api.updateSeries).mockResolvedValue({ ...mockSeries[0], title: '更新済み' });
  vi.mocked(api.deleteSeries).mockResolvedValue(undefined);
});

describe('useSeries', () => {
  it('初期状態は series=[] isLoading=true', async () => {
    const { result } = renderHook(() => useSeries());
    expect(result.current.series).toEqual([]);
    expect(result.current.isLoading).toBe(true);
    await act(async () => {}); // 非同期 state 更新を flush
  });

  it('マウント後に getSeries が呼ばれて series が更新される', async () => {
    const { result } = renderHook(() => useSeries());
    await act(async () => {});
    expect(api.getSeries).toHaveBeenCalled();
    expect(result.current.series).toEqual(mockSeries);
  });

  it('createSeries を呼ぶと API が呼ばれ一覧が再取得される', async () => {
    const { result } = renderHook(() => useSeries());
    await act(async () => {
      await result.current.createSeries({ title: '新シリーズ' });
    });
    expect(api.createSeries).toHaveBeenCalledWith({ title: '新シリーズ' });
    expect(api.getSeries).toHaveBeenCalledTimes(2);
  });

  it('updateSeries を呼ぶと API が呼ばれ一覧が再取得される', async () => {
    const { result } = renderHook(() => useSeries());
    await act(async () => {
      await result.current.updateSeries(1, { title: '更新済み' });
    });
    expect(api.updateSeries).toHaveBeenCalledWith(1, { title: '更新済み' });
    expect(api.getSeries).toHaveBeenCalledTimes(2);
  });

  it('deleteSeries を呼ぶと API が呼ばれ一覧が再取得される', async () => {
    const { result } = renderHook(() => useSeries());
    await act(async () => {
      await result.current.deleteSeries(2);
    });
    expect(api.deleteSeries).toHaveBeenCalledWith(2);
    expect(api.getSeries).toHaveBeenCalledTimes(2);
  });

  // 統合ダイアログは api を直接呼ぶため、実行成功後に一覧を再取得する手段が要る
  // （useCreators/usePublishers と同じ形で refresh を公開する）
  it('refresh を呼ぶと series が再取得される', async () => {
    const { result } = renderHook(() => useSeries());
    await act(async () => {});
    await act(async () => {
      await result.current.refresh();
    });
    expect(api.getSeries).toHaveBeenCalledTimes(2);
  });
});

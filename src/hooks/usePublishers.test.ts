import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePublishers } from './usePublishers';
import { api } from '../services/api';
import type { PublisherWithUsage } from '../services/api';

vi.mock('../services/api');

const mockPublishers: PublisherWithUsage[] = [
  { id: 1, name: 'パブA', nameReading: null, iconPath: null, usageCount: 3, links: [], aliases: [] },
  { id: 2, name: 'パブB', nameReading: null, iconPath: '/icon.png', usageCount: 0, links: [], aliases: [] }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getPublishers).mockResolvedValue(mockPublishers);
  vi.mocked(api.createPublisher).mockResolvedValue({
    id: 3,
    name: '新パブ',
    nameReading: null,
    iconPath: null,
    usageCount: 0,
    links: [],
    aliases: []
  });
  vi.mocked(api.updatePublisher).mockResolvedValue({ ...mockPublishers[0], name: '更新済み' });
  vi.mocked(api.deletePublisher).mockResolvedValue(undefined);
});

describe('usePublishers', () => {
  it('初期状態は publishers=[] isLoading=true', async () => {
    const { result } = renderHook(() => usePublishers());
    expect(result.current.publishers).toEqual([]);
    expect(result.current.isLoading).toBe(true);
    await act(async () => {}); // 非同期 state 更新を flush
  });

  it('マウント後に getPublishers が呼ばれて publishers が更新される', async () => {
    const { result } = renderHook(() => usePublishers());
    await act(async () => {});
    expect(api.getPublishers).toHaveBeenCalled();
    expect(result.current.publishers).toEqual(mockPublishers);
  });

  it('createPublisher を呼ぶと API が呼ばれ一覧が再取得される', async () => {
    const { result } = renderHook(() => usePublishers());
    await act(async () => {
      await result.current.createPublisher({ name: '新パブ' });
    });
    expect(api.createPublisher).toHaveBeenCalledWith({ name: '新パブ' });
    expect(api.getPublishers).toHaveBeenCalledTimes(2);
  });

  it('updatePublisher を呼ぶと API が呼ばれ一覧が再取得される', async () => {
    const { result } = renderHook(() => usePublishers());
    await act(async () => {
      await result.current.updatePublisher(1, { name: '更新済み' });
    });
    expect(api.updatePublisher).toHaveBeenCalledWith(1, { name: '更新済み' });
    expect(api.getPublishers).toHaveBeenCalledTimes(2);
  });

  it('deletePublisher を呼ぶと API が呼ばれ一覧が再取得される', async () => {
    const { result } = renderHook(() => usePublishers());
    await act(async () => {
      await result.current.deletePublisher(2);
    });
    expect(api.deletePublisher).toHaveBeenCalledWith(2);
    expect(api.getPublishers).toHaveBeenCalledTimes(2);
  });
});

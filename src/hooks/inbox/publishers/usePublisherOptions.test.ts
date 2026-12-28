import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('../../../services/api', () => ({
  api: { getPublishers: vi.fn() }
}));

import { api } from '../../../services/api';
import { usePublisherOptions } from './usePublisherOptions';

const mockGet = vi.mocked(api.getPublishers);
const pub = (id: number, name = `P${id}`) =>
  ({ id, name, nameReading: null, iconPath: null, aliases: [], links: [], usageCount: 0 }) as never;

beforeEach(() => vi.clearAllMocks());

describe('usePublisherOptions', () => {
  it('1 回だけ取り、取れるまでは loaded=false', async () => {
    mockGet.mockResolvedValue([pub(1), pub(2)]);
    const { result, rerender } = renderHook(() => usePublisherOptions());
    expect(result.current.loaded).toBe(false);
    expect(result.current.options).toEqual([]);
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.options.map((o) => o.id)).toEqual([1, 2]);
    rerender();
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('取得失敗は loaded=false のまま（空配列で成功を装わない）', async () => {
    mockGet.mockRejectedValue(new Error('落ちた'));
    const { result } = renderHook(() => usePublisherOptions());
    await waitFor(() => expect(result.current.error).toBe('落ちた'));
    expect(result.current.loaded).toBe(false);
  });

  it('add で作ったものを足す（同じ id は重ねない）', async () => {
    mockGet.mockResolvedValue([pub(1)]);
    const { result } = renderHook(() => usePublisherOptions());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    act(() => result.current.add(pub(9)));
    act(() => result.current.add(pub(9)));
    expect(result.current.options.map((o) => o.id)).toEqual([1, 9]);
  });
});

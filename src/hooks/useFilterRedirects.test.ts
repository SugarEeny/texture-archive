import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useFilterRedirects } from './useFilterRedirects';

vi.mock('../services/api', () => ({
  api: { getFilterRedirects: vi.fn() }
}));

import { api } from '../services/api';

const mockGet = vi.mocked(api.getFilterRedirects);

const response = {
  tags: [{ fromId: 12, fromTitle: '旧', to: [{ id: 1, title: '新' }] }],
  platforms: [{ fromId: 5, fromName: '旧PF', to: { id: 6, name: '新PF' } }]
};

beforeEach(() => {
  mockGet.mockReset();
});

describe('useFilterRedirects', () => {
  it('id が空なら API を呼ばない', () => {
    const { result } = renderHook(() => useFilterRedirects({ tagIds: [], platformIds: [] }));

    expect(mockGet).not.toHaveBeenCalled();
    expect(result.current.tags.size).toBe(0);
    expect(result.current.platforms.size).toBe(0);
  });

  it('統合先を id → { from, to } の Map にする（分割は「・」区切り）', async () => {
    mockGet.mockResolvedValue({
      tags: [
        {
          fromId: 12,
          fromTitle: '旧',
          to: [
            { id: 1, title: 'A' },
            { id: 2, title: 'B' }
          ]
        }
      ],
      platforms: response.platforms
    });

    const { result } = renderHook(() => useFilterRedirects({ tagIds: [12], platformIds: [5] }));

    await waitFor(() => expect(result.current.tags.size).toBe(1));
    expect(result.current.tags.get(12)).toEqual({ from: '旧', to: 'A・B' });
    expect(result.current.platforms.get(5)).toEqual({ from: '旧PF', to: '新PF' });
  });

  it('同じ id の集合なら再レンダーしても引き直さず、変わったら引き直す', async () => {
    mockGet.mockResolvedValue(response);
    const { result, rerender } = renderHook(
      ({ tagIds }: { tagIds: number[] }) => useFilterRedirects({ tagIds, platformIds: [] }),
      { initialProps: { tagIds: [12] } }
    );
    await waitFor(() => expect(result.current.tags.size).toBe(1));

    rerender({ tagIds: [12] });
    expect(mockGet).toHaveBeenCalledTimes(1);

    rerender({ tagIds: [12, 13] });
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(mockGet).toHaveBeenLastCalledWith({ tagIds: [12, 13], platformIds: [] });
  });

  it('id が空に戻ると結果も空に戻る', async () => {
    mockGet.mockResolvedValue(response);
    const { result, rerender } = renderHook(
      ({ tagIds }: { tagIds: number[] }) => useFilterRedirects({ tagIds, platformIds: [] }),
      { initialProps: { tagIds: [12] } }
    );
    await waitFor(() => expect(result.current.tags.size).toBe(1));

    rerender({ tagIds: [] });

    expect(result.current.tags.size).toBe(0);
  });

  it('失敗は握り潰して空のまま', async () => {
    mockGet.mockRejectedValue(new Error('boom'));

    const { result } = renderHook(() => useFilterRedirects({ tagIds: [12], platformIds: [] }));

    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(result.current.tags.size).toBe(0);
  });
});

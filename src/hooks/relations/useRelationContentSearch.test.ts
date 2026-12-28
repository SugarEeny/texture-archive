import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRelationContentSearch } from './useRelationContentSearch';
import { api } from '../../services/api';
import { createMockPurchaseContent } from '../../test-utils/mockContent';

vi.mock('../../services/api', () => ({ api: { getContents: vi.fn() } }));

const getContents = vi.mocked(api.getContents);
const page = (id: number) => ({
  items: [createMockPurchaseContent({ id, title: `作品${id}` })],
  totalCount: 1,
  page: 1,
  pageSize: 20,
  totalPages: 1
});

const flush = () => act(() => vi.advanceTimersByTimeAsync(300));

beforeEach(() => {
  vi.useFakeTimers();
  getContents.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('useRelationContentSearch', () => {
  it('古い応答が新しい検索結果を上書きしない', async () => {
    let resolveOld!: (value: ReturnType<typeof page>) => void;
    getContents.mockImplementation((params) =>
      params?.searchQuery === 'a'
        ? new Promise((resolve) => (resolveOld = resolve))
        : Promise.resolve(page(2))
    );
    const { result, rerender } = renderHook(({ q }) => useRelationContentSearch(q), {
      initialProps: { q: 'a' }
    });
    rerender({ q: 'ab' });
    await flush();
    await act(async () => resolveOld(page(1)));
    expect(result.current.items?.map((c) => c.id)).toEqual([2]);
  });

  it('応答が作品一覧でなければ失敗にする', async () => {
    getContents.mockResolvedValue({ error: 'x' } as never);
    const { result } = renderHook(() => useRelationContentSearch(''));
    await flush();
    expect(result.current).toEqual({ items: null, hasFailed: true });
  });
});

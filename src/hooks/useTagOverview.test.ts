import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../services/api', () => ({ api: { getTagOverview: vi.fn() } }));

import { api } from '../services/api';
import { useTagOverview } from './useTagOverview';

const mockGet = vi.mocked(api.getTagOverview);
const TAGS = [
  {
    id: 1,
    title: 'a',
    categoryId: null,
    iconPath: null,
    adult: false,
    contentCount: 1,
    thumbnails: []
  }
];

beforeEach(() => vi.clearAllMocks());

describe('useTagOverview', () => {
  it('取得中は isLoading、取得後にタグを返す', async () => {
    mockGet.mockResolvedValue(TAGS);
    const { result } = renderHook(() => useTagOverview());
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.tags).toEqual(TAGS);
  });

  it('refresh で取り直す', async () => {
    mockGet.mockResolvedValue(TAGS);
    const { result } = renderHook(() => useTagOverview());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.refresh());
    expect(mockGet).toHaveBeenCalledTimes(2);
  });
});

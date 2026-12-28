import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../services/api', () => ({ api: { getTagProfile: vi.fn() } }));

import { api } from '../services/api';
import { useTagProfile } from './useTagProfile';
import { TagRedirectedError } from '../services/api/tagCatalogApi';

const mockGet = vi.mocked(api.getTagProfile);
const PROFILE = {
  id: 5,
  title: '水着',
  categoryId: 1,
  iconPath: null,
  adult: false,
  totalCount: 3,
  parents: [],
  aliases: []
};

beforeEach(() => vi.clearAllMocks());

describe('useTagProfile', () => {
  it('取得中は isLoading、取得後に profile を返す', async () => {
    mockGet.mockResolvedValue(PROFILE);
    const { result } = renderHook(() => useTagProfile(5));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockGet).toHaveBeenCalledWith(5);
    expect(result.current.profile).toEqual(PROFILE);
    expect(result.current.notFound).toBe(false);
  });

  it('失敗したら notFound', async () => {
    mockGet.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useTagProfile(999));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.profile).toBeNull();
    expect(result.current.notFound).toBe(true);
  });

  it('統合・分割で消えたタグなら redirect に引き継ぎ先を入れる（notFound も立てる）', async () => {
    const redirect = { fromTitle: '佐藤', to: [{ id: 2, title: '佐藤太郎' }] };
    mockGet.mockRejectedValue(new TagRedirectedError(redirect));
    const { result } = renderHook(() => useTagProfile(900));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.redirect).toEqual(redirect);
    expect(result.current.notFound).toBe(true);
  });

  it('普通の失敗では redirect は null', async () => {
    mockGet.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useTagProfile(999));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.redirect).toBeNull();
  });

  it('id が変わったら取り直す', async () => {
    mockGet.mockResolvedValue(PROFILE);
    const { result, rerender } = renderHook(({ id }) => useTagProfile(id), {
      initialProps: { id: 5 }
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    rerender({ id: 6 });
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith(6));
  });
});

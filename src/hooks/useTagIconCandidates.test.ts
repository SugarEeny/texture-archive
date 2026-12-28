import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('@/services/api', () => ({ api: { getTagIconCandidates: vi.fn() } }));

import { api } from '@/services/api';
import { useTagIconCandidates } from './useTagIconCandidates';

const mockGet = vi.mocked(api.getTagIconCandidates);
const DATA = {
  total: 1,
  items: [{ contentId: 1, title: 'A', contentTypeId: 'manga', thumbnailUrl: '/t/1' }]
};

// mockReset だと mockRejectedValue の後に未処理の拒否として報告されるので clear にする
beforeEach(() => vi.clearAllMocks());

describe('useTagIconCandidates', () => {
  it('閉じている間は取得しない', () => {
    const { result } = renderHook(() => useTagIconCandidates(3, false));
    expect(mockGet).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
    expect(result.current.items).toEqual([]);
  });

  it('開くと取得し、loading → items / total になる', async () => {
    mockGet.mockResolvedValue(DATA);
    const { result, rerender } = renderHook(({ open }) => useTagIconCandidates(3, open), {
      initialProps: { open: false }
    });
    rerender({ open: true });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockGet).toHaveBeenCalledWith(3);
    expect(result.current.items).toEqual(DATA.items);
    expect(result.current.total).toBe(1);
    expect(result.current.error).toBeNull();
  });

  it('失敗したら error を立てる', async () => {
    mockGet.mockRejectedValue(new Error('画像候補の取得に失敗しました'));
    const { result } = renderHook(() => useTagIconCandidates(3, true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('画像候補の取得に失敗しました');
    expect(result.current.items).toEqual([]);
  });

  it('開き直すたびに取り直す', async () => {
    mockGet.mockResolvedValue(DATA);
    const { result, rerender } = renderHook(({ open }) => useTagIconCandidates(3, open), {
      initialProps: { open: true }
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender({ open: false });
    rerender({ open: true });
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
  });
});

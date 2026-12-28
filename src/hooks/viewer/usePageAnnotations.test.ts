import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { usePageAnnotations } from './usePageAnnotations';
import type { PageAnnotation } from '../../services/api';

const mockGetPageAnnotations = vi.fn();
const mockSavePageAnnotation = vi.fn();

vi.mock('../../services/api', () => ({
  api: {
    getPageAnnotations: (...args: unknown[]) => mockGetPageAnnotations(...args),
    savePageAnnotation: (...args: unknown[]) => mockSavePageAnnotation(...args)
  }
}));

function makeAnn(page: number, score: number | null = null): PageAnnotation {
  return { page, score, tags: [] };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('usePageAnnotations', () => {
  it('マウント時に注釈を fetch して Map に変換する', async () => {
    mockGetPageAnnotations.mockResolvedValue([makeAnn(3, 4), makeAnn(7, 2)]);

    const { result } = renderHook(() => usePageAnnotations(1));

    await waitFor(() => {
      expect(result.current.annotations.size).toBe(2);
    });

    expect(result.current.annotations.get(3)?.score).toBe(4);
    expect(result.current.annotations.get(7)?.score).toBe(2);
  });

  it('fetch 失敗時は空 Map のまま継続する', async () => {
    mockGetPageAnnotations.mockRejectedValue(new Error('network error'));

    const { result } = renderHook(() => usePageAnnotations(1));

    await waitFor(() => {
      expect(mockGetPageAnnotations).toHaveBeenCalled();
    });

    expect(result.current.annotations.size).toBe(0);
  });

  it('save で楽観的更新 → API レスポンスで確定する', async () => {
    mockGetPageAnnotations.mockResolvedValue([]);
    const saved: PageAnnotation = { page: 5, score: 3, tags: [] };
    mockSavePageAnnotation.mockResolvedValue(saved);

    const { result } = renderHook(() => usePageAnnotations(1));
    await waitFor(() => expect(mockGetPageAnnotations).toHaveBeenCalled());

    await act(() => result.current.save(5, { score: 3 }));

    expect(mockSavePageAnnotation).toHaveBeenCalledWith(1, 5, { score: 3 });
    expect(result.current.annotations.get(5)?.score).toBe(3);
  });

  it('score=null / tags=[] でクリア → 楽観的に Map から削除', async () => {
    const initial: PageAnnotation = { page: 3, score: 4, tags: [] };
    mockGetPageAnnotations.mockResolvedValue([initial]);
    mockSavePageAnnotation.mockResolvedValue({ page: 3, score: null, tags: [] });

    const { result } = renderHook(() => usePageAnnotations(1));
    await waitFor(() => expect(result.current.annotations.get(3)?.score).toBe(4));

    await act(() => result.current.save(3, { score: null, tags: [] }));

    expect(result.current.annotations.has(3)).toBe(false);
  });

  it('save API 失敗でも例外を投げない（サイレント失敗）', async () => {
    mockGetPageAnnotations.mockResolvedValue([]);
    mockSavePageAnnotation.mockRejectedValue(new Error('save failed'));

    const { result } = renderHook(() => usePageAnnotations(1));
    await waitFor(() => expect(mockGetPageAnnotations).toHaveBeenCalled());

    await expect(act(() => result.current.save(1, { score: 5 }))).resolves.toBeUndefined();
  });
});

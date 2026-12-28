import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { api } from '../services/api';
import { useComicInfoPreview } from './useComicInfoPreview';
import type { ComicInfoPreviewResponse } from '../types/comicInfo';

vi.mock('../services/api');

const response: ComicInfoPreviewResponse = {
  xml: '<ComicInfo />',
  reason: null,
  dropped: { creators: [], tags: [], pageTypes: [] },
  existing: 'none',
  currentHash: 'a'.repeat(64),
  writtenHash: null,
  writtenAt: null
};

beforeEach(() => {
  vi.mocked(api.getComicInfoPreview).mockReset();
  vi.mocked(api.getComicInfoPreview).mockResolvedValue(response);
});

describe('useComicInfoPreview', () => {
  it('閉じていれば呼ばない', () => {
    const { result } = renderHook(() => useComicInfoPreview(1, false));
    expect(api.getComicInfoPreview).not.toHaveBeenCalled();
    expect(result.current.data).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('開いたら呼んで data が入る', async () => {
    const { result } = renderHook(() => useComicInfoPreview(1, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(api.getComicInfoPreview).toHaveBeenCalledWith(1);
    expect(result.current.data).toEqual(response);
  });

  it('open のまま contentId が変わったら取り直す', async () => {
    const { result, rerender } = renderHook(
      ({ id }: { id: number }) => useComicInfoPreview(id, true),
      { initialProps: { id: 1 } }
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    vi.mocked(api.getComicInfoPreview).mockResolvedValue({
      ...response,
      xml: '<ComicInfo>2</ComicInfo>'
    });
    rerender({ id: 2 });
    await waitFor(() => expect(result.current.data?.xml).toBe('<ComicInfo>2</ComicInfo>'));
    expect(api.getComicInfoPreview).toHaveBeenLastCalledWith(2);
  });

  it('失敗したらエラーメッセージを返し data は null', async () => {
    vi.mocked(api.getComicInfoPreview).mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useComicInfoPreview(1, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('ComicInfo のプレビューを取得できませんでした');
    expect(result.current.data).toBeNull();
  });

  it('閉じて開き直したら再取得する', async () => {
    const { result, rerender } = renderHook(
      ({ open }: { open: boolean }) => useComicInfoPreview(1, open),
      { initialProps: { open: true } }
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(api.getComicInfoPreview).toHaveBeenCalledTimes(1);
    rerender({ open: false });
    expect(result.current.data).toBeNull();
    rerender({ open: true });
    await waitFor(() => expect(api.getComicInfoPreview).toHaveBeenCalledTimes(2));
  });

  it('reload() で再取得する', async () => {
    const { result } = renderHook(() => useComicInfoPreview(1, true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(api.getComicInfoPreview).toHaveBeenCalledTimes(1);

    vi.mocked(api.getComicInfoPreview).mockResolvedValue({
      ...response,
      xml: '<ComicInfo>after-reload</ComicInfo>'
    });
    act(() => {
      result.current.reload();
    });
    await waitFor(() =>
      expect(result.current.data?.xml).toBe('<ComicInfo>after-reload</ComicInfo>')
    );
    expect(api.getComicInfoPreview).toHaveBeenCalledTimes(2);
  });
});

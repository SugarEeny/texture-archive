import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDocumentSource } from './useDocumentSource';

const apiFetchMock = vi.hoisted(() => vi.fn());
vi.mock('../../../services/apiFetch', () => ({ apiFetch: apiFetchMock }));

const txtFile = { fileIndex: 0, fileName: 'novel.txt', kind: 'txt' as const };

describe('useDocumentSource', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
  });

  it('配信 API から取得してドキュメントモデルを返す', async () => {
    apiFetchMock.mockResolvedValue({
      ok: true,
      blob: async () => new Blob([new TextEncoder().encode('こんにちは')])
    });
    const { result } = renderHook(() => useDocumentSource(42, txtFile));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.model!.blocks[0].text).toBe('こんにちは');
    expect(result.current.error).toBeNull();
    expect(apiFetchMock).toHaveBeenCalledWith('/api/contents/42/document/file?fileIndex=0');
  });

  it('HTTP エラー時は error を返す', async () => {
    apiFetchMock.mockResolvedValue({ ok: false, status: 404 });
    const { result } = renderHook(() => useDocumentSource(42, txtFile));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.model).toBeNull();
    expect(result.current.error).not.toBeNull();
  });

  it('ファイルが null なら何もしない', () => {
    const { result } = renderHook(() => useDocumentSource(42, null));
    expect(result.current).toEqual({ model: null, isLoading: false, error: null });
    expect(apiFetchMock).not.toHaveBeenCalled();
  });
});

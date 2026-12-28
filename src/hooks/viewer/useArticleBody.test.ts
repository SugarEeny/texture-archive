import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useArticleBody } from './useArticleBody';

const apiFetchMock = vi.hoisted(() => vi.fn());
vi.mock('../../services/apiFetch', () => ({ apiFetch: apiFetchMock }));

const ok = (text: string) => ({ ok: true, status: 200, text: () => Promise.resolve(text) });

describe('useArticleBody', () => {
  beforeEach(() => vi.clearAllMocks());

  it('本文を text() で読み、fileIndex を付けて要求する', async () => {
    apiFetchMock.mockResolvedValue(ok('# 本文'));
    const { result } = renderHook(() => useArticleBody(5, 2));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', body: '# 本文' }));
    expect(apiFetchMock).toHaveBeenCalledWith('/api/contents/5/document/file?fileIndex=2');
  });

  it('404 は missing', async () => {
    apiFetchMock.mockResolvedValue({ ok: false, status: 404, text: () => Promise.resolve('') });
    const { result } = renderHook(() => useArticleBody(5, 0));
    await waitFor(() => expect(result.current.status).toBe('missing'));
  });

  it('404 以外の失敗は error', async () => {
    apiFetchMock.mockResolvedValue({ ok: false, status: 500, text: () => Promise.resolve('') });
    const { result } = renderHook(() => useArticleBody(5, 0));
    await waitFor(() => expect(result.current.status).toBe('error'));
  });

  it('fileIndex が null なら要求せず none', () => {
    const { result } = renderHook(() => useArticleBody(5, null));
    expect(result.current.status).toBe('none');
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it('作品を切り替えたら古い応答を捨てる', async () => {
    let resolveFirst: (v: ReturnType<typeof ok>) => void = () => {};
    apiFetchMock
      .mockReturnValueOnce(new Promise((r) => (resolveFirst = r)))
      .mockResolvedValueOnce(ok('新しい本文'));
    const { result, rerender } = renderHook(({ id }) => useArticleBody(id, 0), {
      initialProps: { id: 1 }
    });
    rerender({ id: 2 });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', body: '新しい本文' }));
    resolveFirst(ok('古い本文'));
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current).toEqual({ status: 'ready', body: '新しい本文' });
  });
});

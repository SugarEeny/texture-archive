import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../services/api', () => ({ api: { getArchiveEntries: vi.fn() } }));

import { api } from '../services/api';
import { useArchiveEntry } from './useArchiveEntry';

const mockGet = vi.mocked(api.getArchiveEntries);
const entries = [{ name: 'page001.jpg', size: 1024 }];

beforeEach(() => vi.clearAllMocks());

describe('useArchiveEntry: 開いた1件だけ取る', () => {
  it('fileIndex が未指定のうちは取りに行かない（パネルが閉じている状態）', () => {
    renderHook(() => useArchiveEntry(1, undefined));
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('contentId が未指定でも取りに行かない', () => {
    renderHook(() => useArchiveEntry(undefined, 0));
    expect(mockGet).not.toHaveBeenCalled();
  });

  // 全件版と違い、その1件だけをサーバに要求する
  it('fileIndex を添えて1件だけ要求する', async () => {
    mockGet.mockResolvedValue({ files: [{ fileIndex: 3, entries }] });
    const { result } = renderHook(() => useArchiveEntry(1, 3));
    await waitFor(() => expect(result.current.entries).toEqual(entries));
    expect(mockGet).toHaveBeenCalledWith(1, 3);
  });

  it('応答に該当 fileIndex が無ければ空で返す', async () => {
    mockGet.mockResolvedValue({ files: [] });
    const { result } = renderHook(() => useArchiveEntry(1, 3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.entries).toEqual([]);
  });

  // 全件版が早期 return で state を更新せず、前の中身を貼り付けていた事故と同じ形を避ける
  it('別のファイルへ切り替えた瞬間に前の中身を返さない', async () => {
    mockGet.mockResolvedValue({ files: [{ fileIndex: 0, entries }] });
    const { result, rerender } = renderHook(({ i }: { i: number }) => useArchiveEntry(1, i), {
      initialProps: { i: 0 }
    });
    await waitFor(() => expect(result.current.entries).toEqual(entries));

    mockGet.mockReturnValue(new Promise(() => {}));
    rerender({ i: 1 });
    expect(result.current.entries).toEqual([]);
  });

  it('別の作品へ切り替えた瞬間も前の中身を返さない', async () => {
    mockGet.mockResolvedValue({ files: [{ fileIndex: 0, entries }] });
    const { result, rerender } = renderHook(({ id }: { id: number }) => useArchiveEntry(id, 0), {
      initialProps: { id: 1 }
    });
    await waitFor(() => expect(result.current.entries).toEqual(entries));

    mockGet.mockReturnValue(new Promise(() => {}));
    rerender({ id: 2 });
    expect(result.current.entries).toEqual([]);
  });

  it('失敗を error で伝える（中身は空のまま）', async () => {
    mockGet.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useArchiveEntry(1, 0));
    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.entries).toEqual([]);
  });
});

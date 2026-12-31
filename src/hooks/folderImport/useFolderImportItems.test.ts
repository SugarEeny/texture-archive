import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('../../services/api', () => ({ api: { getFolderImportItems: vi.fn() } }));

import { api } from '../../services/api';
import type { FolderImportItemDto, FolderImportListDto } from '../../types/folderImport';
import { useFolderImportItems, type FolderImportFilters } from './useFolderImportItems';

const getItems = vi.mocked(api.getFolderImportItems);
const row = (id: number, over: object = {}) => ({ id, ...over }) as FolderImportItemDto;
const res = (ids: number[], total: number, selected = 0) =>
  ({
    items: ids.map((id) => row(id)),
    total,
    selected,
    byKind: { all: total }
  }) as unknown as FolderImportListDto;
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const ALL: FolderImportFilters = { kind: 'all', q: '', scanId: null, sort: 'path' };
const render = (initial = ALL) =>
  renderHook(({ filters }) => useFolderImportItems(filters), {
    initialProps: { filters: initial }
  });

beforeEach(() => {
  getItems.mockReset();
});

describe('useFolderImportItems', () => {
  it('続きを継ぎ足し、全部読んだら hasMore が消える', async () => {
    getItems.mockResolvedValueOnce(res(range(1, 100), 150));
    const { result } = render();
    await waitFor(() => expect(result.current.items).toHaveLength(100));
    expect(result.current.hasMore).toBe(true);
    // 境目がずれて 100 が 2 回届いても 1 行にする
    getItems.mockResolvedValueOnce(res(range(100, 150), 150));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.items).toHaveLength(150));
    expect(result.current.hasMore).toBe(false);
    expect(getItems.mock.calls[1][0]).toMatchObject({ page: 2 });
  });

  it('絞り込みや並び順を変えると 1 ページ目から読み直す。その間も件数は前の値を出す', async () => {
    getItems.mockResolvedValueOnce(res([1], 1, 5));
    const { result, rerender } = render();
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    let resolve!: (value: FolderImportListDto) => void;
    getItems.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    rerender({ filters: { kind: 'similar', q: '星', scanId: 3, sort: 'target' } });
    expect(result.current).toMatchObject({ items: [], isLoading: true });
    expect(result.current.counts?.selected).toBe(5);
    expect(getItems).toHaveBeenLastCalledWith({
      kind: 'similar',
      q: '星',
      scanId: 3,
      sort: 'target',
      page: 1
    });
    await act(async () => resolve(res([2], 1, 5)));
    expect(result.current.items.map((i) => i.id)).toEqual([2]);
  });

  it('reload は読み込み済みの全ページを取り直し、その間も行を消さない', async () => {
    getItems.mockResolvedValueOnce(res(range(1, 100), 250));
    const { result } = render();
    await waitFor(() => expect(result.current.items).toHaveLength(100));
    getItems.mockResolvedValueOnce(res(range(101, 200), 250));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.items).toHaveLength(200));
    getItems.mockImplementation(async ({ page }) =>
      res(page === 1 ? range(1, 100) : range(101, 200), 250, 9)
    );
    await act(async () => {
      const done = result.current.reload();
      expect(result.current.items).toHaveLength(200);
      await done;
    });
    expect(result.current.counts?.selected).toBe(9);
    expect(getItems).toHaveBeenCalledTimes(4);
  });

  it('1 件を差し替え、件数だけを取り直す', async () => {
    getItems.mockResolvedValueOnce(res([1, 2], 2));
    const { result } = render();
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    act(() => result.current.replaceItem(row(2, { decision: 'target' })));
    expect(result.current.items[1].decision).toBe('target');
    getItems.mockResolvedValueOnce(res([1], 2, 1));
    await act(() => result.current.refreshCounts());
    expect(getItems.mock.calls.at(-1)![0]).toMatchObject({ page: 1, pageSize: 1 });
    expect(result.current.counts?.selected).toBe(1);
    expect(result.current.items).toHaveLength(2);
  });

  it('読めなければ理由を出し、reload で戻れる', async () => {
    getItems.mockRejectedValueOnce(new Error('つながりません'));
    const { result } = render();
    await waitFor(() => expect(result.current.error).toBe('つながりません'));
    getItems.mockResolvedValueOnce(res([1], 1));
    await act(() => result.current.reload());
    expect(result.current).toMatchObject({ error: null, total: 1 });
  });
});

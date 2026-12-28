import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../../services/api/uploadTasksApi', () => ({
  uploadTasksApi: {
    listUploadTasks: vi.fn(),
    createUploadTask: vi.fn(),
    postUploadTaskEvent: vi.fn()
  }
}));

import { uploadTasksApi } from '../../services/api/uploadTasksApi';
import { useUploadTaskHistory } from './useUploadTaskHistory';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';
import type { UploadTaskListResponse } from '../../../server/helpers/uploadTasks/uploadTaskTypes';

const list = vi.mocked(uploadTasksApi.listUploadTasks);
const counts = { all: 3, completed: 2, failed: 1, cancelled: 0 };

function page(ids: string[], nextCursor: string | null, total = 3): UploadTaskListResponse {
  return {
    tasks: ids.map((id) => createMockUploadTask({ id, status: 'completed' })),
    nextCursor,
    counts,
    total
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// 注: 矢印の戻り値にすると vitest が mock 自身を後始末関数として呼び、拒否が漏れる
beforeEach(() => {
  list.mockReset();
});

describe('useUploadTaskHistory', () => {
  it('1 ページ目を取り、件数と続きの有無を返す', async () => {
    list.mockResolvedValue(page(['a', 'b'], 'c1'));
    const { result } = renderHook(() => useUploadTaskHistory('all', undefined));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.tasks.map((t) => t.id)).toEqual(['a', 'b']);
    expect(result.current.hasMore).toBe(true);
    expect(result.current.counts).toEqual(counts);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ scope: 'history', result: 'all' }));
  });

  it('loadMore でカーソルを渡して継ぎ足し、同時に 2 回は呼ばない', async () => {
    list.mockResolvedValueOnce(page(['a'], 'c1'));
    const { result } = renderHook(() => useUploadTaskHistory('all', undefined));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const more = deferred<UploadTaskListResponse>();
    list.mockReturnValueOnce(more.promise);
    act(() => {
      result.current.loadMore();
      result.current.loadMore();
    });
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'c1' }));
    await act(async () => more.resolve(page(['b'], null)));
    expect(result.current.tasks.map((t) => t.id)).toEqual(['a', 'b']);
    expect(result.current.hasMore).toBe(false);
  });

  it('結果フィルタを変えると 1 ページ目からやり直し、古い応答は捨てる', async () => {
    const first = deferred<UploadTaskListResponse>();
    list.mockReturnValueOnce(first.promise);
    list.mockResolvedValueOnce(page(['failed-1'], null, 1));
    const { result, rerender } = renderHook(({ r }) => useUploadTaskHistory(r, undefined), {
      initialProps: { r: 'all' as 'all' | 'failed' }
    });
    rerender({ r: 'failed' });
    await waitFor(() => expect(result.current.tasks.map((t) => t.id)).toEqual(['failed-1']));
    // 先に出した 'all' の応答が後から届いても上書きしない
    await act(async () => first.resolve(page(['stale'], null)));
    expect(result.current.tasks.map((t) => t.id)).toEqual(['failed-1']);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ result: 'failed' }));
  });

  it('userId を変えると取り直す。変えた直後は古い一覧を出さない', async () => {
    list.mockResolvedValueOnce(page(['a'], null));
    const { result, rerender } = renderHook(({ u }) => useUploadTaskHistory('all', u), {
      initialProps: { u: undefined as string | undefined }
    });
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));
    const next = deferred<UploadTaskListResponse>();
    list.mockReturnValueOnce(next.promise);
    rerender({ u: 'u2' });
    expect(result.current.tasks).toEqual([]);
    expect(result.current.isLoading).toBe(true);
    await act(async () => next.resolve(page(['b'], null)));
    expect(result.current.tasks.map((t) => t.id)).toEqual(['b']);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ userId: 'u2' }));
  });

  it('フィルタを変えた後に届いた古い loadMore の応答は捨てる', async () => {
    list.mockResolvedValueOnce(page(['a'], 'c1'));
    const { result, rerender } = renderHook(({ r }) => useUploadTaskHistory(r, undefined), {
      initialProps: { r: 'all' as 'all' | 'completed' }
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const more = deferred<UploadTaskListResponse>();
    list.mockReturnValueOnce(more.promise);
    act(() => result.current.loadMore());
    list.mockResolvedValueOnce(page(['x'], null, 1));
    rerender({ r: 'completed' });
    await waitFor(() => expect(result.current.tasks.map((t) => t.id)).toEqual(['x']));
    await act(async () => more.resolve(page(['late'], null)));
    expect(result.current.tasks.map((t) => t.id)).toEqual(['x']);
  });

  it('取得に失敗したら error を返す', async () => {
    const failing = deferred<UploadTaskListResponse>();
    list.mockReturnValue(failing.promise);
    const { result } = renderHook(() => useUploadTaskHistory('all', undefined));
    await act(async () => failing.reject(new Error('boom')));
    expect(result.current.error).toBe('boom');
    expect(result.current.isLoading).toBe(false);
    expect(result.current.tasks).toEqual([]);
  });

  it('reload で 1 ページ目を取り直す', async () => {
    list.mockResolvedValueOnce(page(['a'], null));
    const { result } = renderHook(() => useUploadTaskHistory('all', undefined));
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));
    list.mockResolvedValueOnce(page(['new', 'a'], null));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.tasks.map((t) => t.id)).toEqual(['new', 'a']));
  });
});

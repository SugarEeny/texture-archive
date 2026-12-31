import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { TagDataProvider } from '../contexts/TagDataProvider';
import { useTagCacheInvalidation } from './useTagCacheInvalidation';
import { useFilterTagData, resetFilterTagDataForTest } from './useFilterTagData';
import { setCache, isStale, clearAllCache, subscribeToCacheInvalidation } from './useContentsCache';

const mockTagCategories = [{ id: 1, name: 'ジャンル', autoSplit: false }];
const mockAllTags = [
  {
    id: 1,
    name: 'アクション',
    categoryId: 1,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 5,
    aliases: []
  }
];
// 統合後を模したデータ（タグが 1 件にまとめられ、名前も変わっている）
const mergedTags = [
  {
    id: 1,
    name: 'アクション（統合後）',
    categoryId: 1,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 8,
    aliases: []
  }
];

vi.mock('../services/api', () => ({
  api: {
    getTagCategories: vi.fn(),
    getAllTags: vi.fn()
  }
}));

import { api } from '../services/api';

function createDeferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve: (value: T) => resolve(value) };
}

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(TagDataProvider, null, children);

/** Provider をマウントし、初回フェッチが終わった状態の無効化関数を得る */
async function renderInvalidation() {
  const rendered = renderHook(() => useTagCacheInvalidation(), { wrapper });
  await waitFor(() => {
    expect(api.getAllTags).toHaveBeenCalled();
  });
  await act(async () => {});
  return rendered;
}

const getAllTagsCallCount = () => vi.mocked(api.getAllTags).mock.calls.length;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getTagCategories).mockResolvedValue(mockTagCategories);
  vi.mocked(api.getAllTags).mockResolvedValue(mockAllTags);
  // モジュールレベルキャッシュを持つ消費側なので beforeEach でリセットする
  resetFilterTagDataForTest();
  clearAllCache();
});

describe('useTagCacheInvalidation', () => {
  it('TagDataContext を再取得する', async () => {
    const { result } = await renderInvalidation();
    vi.mocked(api.getAllTags).mockResolvedValue(mergedTags);

    await act(async () => {
      await result.current();
    });

    expect(api.getTagCategories).toHaveBeenCalledTimes(2);
    expect(api.getAllTags).toHaveBeenCalledTimes(2);
  });

  it('useFilterTagData のモジュールレベルキャッシュを捨てて次のマウントで取り直させる', async () => {
    const { result } = await renderInvalidation();

    // ドロワーを開く（1 回目のマウントで取得 → 閉じて開き直しても dedup で追加取得しない）
    const first = renderHook(() => useFilterTagData());
    await waitFor(() => expect(first.result.current.allTags).toHaveLength(1));
    first.unmount();
    const cached = getAllTagsCallCount();

    const second = renderHook(() => useFilterTagData());
    await waitFor(() => expect(second.result.current.allTags).toHaveLength(1));
    second.unmount();
    expect(getAllTagsCallCount()).toBe(cached);

    // タグを書き換えた後は、次にドロワーを開いた時点で新しい内容になる
    vi.mocked(api.getAllTags).mockResolvedValue(mergedTags);
    await act(async () => {
      await result.current();
    });

    const third = renderHook(() => useFilterTagData());
    await waitFor(() => {
      expect(third.result.current.allTags[0]?.name).toBe('アクション（統合後）');
    });
    third.unmount();
  });

  it('作品一覧キャッシュを全キー stale にする（カードのタグ名が古いままにならない）', async () => {
    const { result } = await renderInvalidation();
    setCache('contents:1', { items: [], page: 1, totalPages: 1 });
    setCache('contents:2', { items: [], page: 1, totalPages: 1 });
    expect(isStale('contents:1')).toBe(false);

    await act(async () => {
      await result.current();
    });

    expect(isStale('contents:1')).toBe(true);
    expect(isStale('contents:2')).toBe(true);
  });

  it('一覧キャッシュの無効化通知は TagDataContext の再取得が終わってから飛ぶ', async () => {
    // 先に通知すると、一覧の再取得が「古いタグマスタ」を見たまま走ってしまう
    const { result } = await renderInvalidation();
    const deferred = createDeferred<typeof mergedTags>();
    vi.mocked(api.getAllTags).mockImplementationOnce(() => deferred.promise);

    const listener = vi.fn();
    const unsubscribe = subscribeToCacheInvalidation(listener);

    const pending = result.current();
    await act(async () => {});
    expect(listener).not.toHaveBeenCalled();

    await act(async () => {
      deferred.resolve(mergedTags);
      await pending;
    });
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
  });

  it('再レンダーしても同じ関数参照を返す', async () => {
    const { result, rerender } = await renderInvalidation();
    const before = result.current;

    rerender();

    expect(result.current).toBe(before);
  });
});

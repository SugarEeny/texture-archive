import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useInfiniteContents } from './useInfiniteContents';
import { api } from '../services/api';
import { invalidateCache, clearAllCache } from './useContentsCache';
import { defaultFilterState } from '../types/ui';
import type { Content, FilterState, SortState } from '../types/ui';

// フィルタ項目が増えるたびに手組みが壊れるので既定値を使う
const emptyFilter: FilterState = { ...defaultFilterState };

vi.mock('../services/api', () => ({
  api: {
    getContents: vi.fn()
  }
}));

const makeContent = (id: number): Content =>
  ({
    id,
    title: `作品${id}`,
    type: 'manga',
    tags: [],
    creatorList: []
  }) as unknown as Content;

const makePage = (items: Content[], page: number, totalPages: number) => ({
  items,
  page,
  pageSize: 2,
  totalCount: totalPages * 2,
  totalPages
});

beforeEach(() => {
  vi.clearAllMocks();
  // clearAllMocks は mockResolvedValueOnce のキューを消さない。デバウンスで実際には
  // 飛ばずに終わったテストの「使い残し」が次のテストの1回目に混入するため実装ごと捨てる
  vi.mocked(api.getContents).mockReset();
  // invalidateCache() は SWR 化により delete しなくなったため、
  // テスト間のキャッシュキー跨ぎでの状態リセットには clearAllCache() を使う
  clearAllCache();
});

describe('useInfiniteContents', () => {
  it('マウント時に page=1 でフェッチし products にセットする', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(
      makePage([makeContent(1), makeContent(2)], 1, 3)
    );

    const { result } = renderHook(() => useInfiniteContents(2));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(api.getContents).toHaveBeenCalledWith({ page: 1, pageSize: 2 });
    expect(result.current.products).toHaveLength(2);
    expect(result.current.products[0].id).toBe(1);
  });

  it('フェッチ中は isLoading が true になる', async () => {
    let resolve!: (v: ReturnType<typeof makePage>) => void;
    vi.mocked(api.getContents).mockReturnValueOnce(
      new Promise((r) => {
        resolve = r;
      })
    );

    const { result } = renderHook(() => useInfiniteContents(2));

    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      resolve(makePage([makeContent(1)], 1, 1));
    });

    expect(result.current.isLoading).toBe(false);
  });

  it('totalPages > page のとき hasMore が true', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(
      makePage([makeContent(1), makeContent(2)], 1, 3)
    );

    const { result } = renderHook(() => useInfiniteContents(2));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.hasMore).toBe(true);
  });

  it('totalPages === page のとき hasMore が false', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([makeContent(1)], 1, 1));

    const { result } = renderHook(() => useInfiniteContents(2));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.hasMore).toBe(false);
  });

  it('loadMore() を呼ぶと次ページを fetch して products に追記する', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1), makeContent(2)], 1, 2))
      .mockResolvedValueOnce(makePage([makeContent(3), makeContent(4)], 2, 2));

    const { result } = renderHook(() => useInfiniteContents(2));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      result.current.loadMore();
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(api.getContents).toHaveBeenCalledTimes(2);
    expect(api.getContents).toHaveBeenLastCalledWith({ page: 2, pageSize: 2 });
    expect(result.current.products).toHaveLength(4);
    expect(result.current.products[2].id).toBe(3);
    expect(result.current.hasMore).toBe(false);
  });

  it('isLoading 中に loadMore() を呼んでも無視される', async () => {
    let resolve!: (v: ReturnType<typeof makePage>) => void;
    vi.mocked(api.getContents).mockReturnValueOnce(
      new Promise((r) => {
        resolve = r;
      })
    );

    const { result } = renderHook(() => useInfiniteContents(2));

    expect(result.current.isLoading).toBe(true);

    act(() => {
      result.current.loadMore();
    });

    await act(async () => {
      resolve(makePage([makeContent(1)], 1, 1));
    });

    // loadMore 中の呼び出しは無視されるので getContents は 1 回のみ
    expect(api.getContents).toHaveBeenCalledTimes(1);
  });

  it('hasMore が false のとき loadMore() を呼んでも fetch しない', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([makeContent(1)], 1, 1));

    const { result } = renderHook(() => useInfiniteContents(2));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasMore).toBe(false);

    await act(async () => {
      result.current.loadMore();
    });

    expect(api.getContents).toHaveBeenCalledTimes(1);
  });

  it('publisherId オプションを渡すと getContents に publisherId が渡る', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([makeContent(1)], 1, 1));

    const { result } = renderHook(() => useInfiniteContents(2, '', { publisherId: 10 }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(api.getContents).toHaveBeenCalledWith(expect.objectContaining({ publisherId: 10 }));
  });

  it('creatorRole オプションを渡すと getContents に creatorRole が渡る', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([makeContent(1)], 1, 1));

    const { result } = renderHook(() =>
      useInfiniteContents(2, '', { creatorId: 10, creatorRole: 'illust' })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(api.getContents).toHaveBeenCalledWith(
      expect.objectContaining({ creatorRole: 'illust' })
    );
  });

  it('searchQuery を渡すと getContents に searchQuery が渡る', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([makeContent(1)], 1, 1));

    const { result } = renderHook(() => useInfiniteContents(2, '漫画'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(api.getContents).toHaveBeenCalledWith({ page: 1, pageSize: 2, searchQuery: '漫画' });
  });

  it('filterState を渡すと getContents に filters が渡る', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([makeContent(1)], 1, 1));

    const filter: FilterState = { ...emptyFilter, contentTypes: ['manga'] };
    const { result } = renderHook(() => useInfiniteContents(2, '', { filterState: filter }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(api.getContents).toHaveBeenCalledWith(expect.objectContaining({ filters: filter }));
  });

  it('filterState が変わると page=1 にリセットして再フェッチする', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1)], 1, 1))
      .mockResolvedValueOnce(makePage([makeContent(2)], 1, 1));

    const { result, rerender } = renderHook(
      ({ filter }: { filter: FilterState }) => useInfiniteContents(2, '', { filterState: filter }),
      { initialProps: { filter: emptyFilter } }
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.products[0].id).toBe(1);

    rerender({ filter: { ...emptyFilter, contentTypes: ['game'] } });
    // 条件変更後は再取得までに debounce の間があるため、isLoading ではなく結果の到着を待つ
    await waitFor(() => expect(result.current.products[0]?.id).toBe(2));

    expect(api.getContents).toHaveBeenLastCalledWith(
      expect.objectContaining({ filters: { ...emptyFilter, contentTypes: ['game'] }, page: 1 })
    );
    expect(result.current.products).toHaveLength(1);
    expect(result.current.products[0].id).toBe(2);
  });

  it('sortState を渡すと getContents に sort が渡る', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([makeContent(1)], 1, 1));

    const sort: SortState = [
      { field: 'date', order: 'desc' },
      { field: 'title', order: 'asc' }
    ];
    const { result } = renderHook(() => useInfiniteContents(2, '', { sortState: sort }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(api.getContents).toHaveBeenCalledWith(expect.objectContaining({ sort }));
  });

  it('trash を渡すと getContents に trash が渡る', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([makeContent(1)], 1, 1));

    const { result } = renderHook(() => useInfiniteContents(2, '', { trash: true }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(api.getContents).toHaveBeenCalledWith(expect.objectContaining({ trash: true }));
  });

  it('trash 未指定なら trash はリクエストに載らない', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([makeContent(1)], 1, 1));

    const { result } = renderHook(() => useInfiniteContents(2));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(api.getContents).toHaveBeenCalledWith({ page: 1, pageSize: 2 });
  });

  // cacheKey はスクロール位置・アンカーの識別子でもある。ここが同じだと
  // ゴミ箱と作品一覧で互いのキャッシュ・スクロール位置を踏む
  it('trash の有無で cacheKey が別になる', async () => {
    vi.mocked(api.getContents).mockResolvedValue(makePage([makeContent(1)], 1, 1));

    const { result: normal } = renderHook(() => useInfiniteContents(2));
    const { result: trash } = renderHook(() => useInfiniteContents(2, '', { trash: true }));

    expect(normal.current.cacheKey).not.toBe(trash.current.cacheKey);
  });

  it('キャッシュヒット時は api.getContents を呼ばず isLoading が false のまま', async () => {
    // 1回目のフェッチでキャッシュにデータを溜める
    vi.mocked(api.getContents).mockResolvedValueOnce(
      makePage([makeContent(1), makeContent(2)], 1, 1)
    );
    const { result: r1, unmount } = renderHook(() => useInfiniteContents(2));
    await waitFor(() => expect(r1.current.isLoading).toBe(false));
    unmount();

    // 2回目マウント: キャッシュヒットでフェッチしない
    vi.clearAllMocks();
    const { result: r2 } = renderHook(() => useInfiniteContents(2));
    expect(r2.current.isLoading).toBe(false);
    expect(r2.current.products).toHaveLength(2);
    expect(api.getContents).not.toHaveBeenCalled();
  });

  it('refetch() 後はキャッシュが無効化されて再フェッチされる', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1)], 1, 1))
      .mockResolvedValueOnce(makePage([makeContent(2)], 1, 1));

    const { result } = renderHook(() => useInfiniteContents(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(api.getContents).toHaveBeenCalledTimes(2);
    expect(result.current.products[0].id).toBe(2);
  });

  it('loadMore() 後にキャッシュが更新される（再マウント時に全件取得できる）', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1), makeContent(2)], 1, 2))
      .mockResolvedValueOnce(makePage([makeContent(3), makeContent(4)], 2, 2));

    const { result, unmount } = renderHook(() => useInfiniteContents(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    unmount();

    // 再マウント: キャッシュから4件取得できる
    vi.clearAllMocks();
    const { result: r2 } = renderHook(() => useInfiniteContents(2));
    expect(r2.current.products).toHaveLength(4);
    expect(api.getContents).not.toHaveBeenCalled();
  });

  it('searchQuery が変わると page=1 にリセットして再フェッチする', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1)], 1, 1))
      .mockResolvedValueOnce(makePage([makeContent(2)], 1, 1));

    const { result, rerender } = renderHook(({ q }: { q: string }) => useInfiniteContents(2, q), {
      initialProps: { q: '' }
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.products[0].id).toBe(1);

    rerender({ q: 'ゲーム' });

    // 条件変更後は再取得までに debounce の間があるため、isLoading ではなく結果の到着を待つ
    await waitFor(() => expect(result.current.products[0]?.id).toBe(2));

    expect(api.getContents).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 2,
      searchQuery: 'ゲーム'
    });
    expect(result.current.products).toHaveLength(1);
    expect(result.current.products[0].id).toBe(2);
  });

  it('cacheKey が変化してキャッシュがある場合、products が即座に新しいキャッシュのデータに更新される', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1)], 1, 1))
      .mockResolvedValueOnce(makePage([makeContent(2)], 1, 1));

    const { result, rerender } = renderHook(({ q }: { q: string }) => useInfiniteContents(2, q), {
      initialProps: { q: '' }
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.products[0].id).toBe(1);

    // 'test' クエリでフェッチしてキャッシュを作る
    rerender({ q: 'test' });
    await waitFor(() => expect(result.current.products[0]?.id).toBe(2));

    vi.clearAllMocks();

    // '' に戻す → キャッシュヒット → products が即座に [content(1)] に更新される
    rerender({ q: '' });
    await waitFor(() => expect(result.current.products[0]?.id).toBe(1));
    expect(api.getContents).not.toHaveBeenCalled();
  });

  it('invalidateCache() を外部から呼ぶと windowed revalidation で products が更新される（isLoading は false のまま＝背景更新）', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1)], 1, 1))
      .mockResolvedValueOnce(makePage([makeContent(99)], 1, 1));

    const { result } = renderHook(() => useInfiniteContents(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.products[0].id).toBe(1);

    await act(async () => {
      invalidateCache();
    });

    // 背景更新のため isLoading は一度も true にならない
    expect(result.current.isLoading).toBe(false);
    await waitFor(() => expect(result.current.products[0].id).toBe(99));
    expect(api.getContents).toHaveBeenCalledTimes(2);
    // 読み込み済みページぶん（1ページ = 2件）で再取得する。件数ちょうど（1件）に
    // 絞ると、増えた作品が窓の外に落ちて出てこなくなる
    expect(api.getContents).toHaveBeenLastCalledWith({ page: 1, pageSize: 2 });
  });

  it('revalidate 実行中に届いた invalidate を取りこぼさず、完了後に再検証する', async () => {
    let resolveA!: (v: ReturnType<typeof makePage>) => void;
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1)], 1, 1)) // マウント
      .mockReturnValueOnce(
        new Promise((r) => {
          resolveA = r;
        })
      ) // 1回目 revalidate（実行中のまま保留）
      .mockResolvedValueOnce(makePage([makeContent(100)], 1, 1)); // フォローアップ revalidate

    const { result } = renderHook(() => useInfiniteContents(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.products[0].id).toBe(1);

    // 1回目の invalidate → revalidate 開始（保留状態にする）
    act(() => {
      invalidateCache();
    });
    await waitFor(() => expect(api.getContents).toHaveBeenCalledTimes(2));

    // revalidate 実行中に 2回目の invalidate（＝閉じる直前フラッシュ相当）
    act(() => {
      invalidateCache();
    });

    // 1回目 revalidate を解決
    await act(async () => {
      resolveA(makePage([makeContent(99)], 1, 1));
    });

    // 取りこぼさずフォローアップ revalidate が走り、最新（100）が反映される
    await waitFor(() => expect(api.getContents).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(result.current.products[0].id).toBe(100));
  });

  it('stale キャッシュでマウントすると products を同期表示しつつ背景で再取得する', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(
      makePage([makeContent(1), makeContent(2)], 1, 1)
    );
    const { result: r1, unmount } = renderHook(() => useInfiniteContents(2));
    await waitFor(() => expect(r1.current.isLoading).toBe(false));
    unmount();

    // ビューアー滞在中の進捗保存等で invalidateCache() が呼ばれた状況を再現
    invalidateCache();

    vi.clearAllMocks();
    vi.mocked(api.getContents).mockResolvedValueOnce(
      makePage([makeContent(1), makeContent(2)], 1, 1)
    );

    const { result: r2 } = renderHook(() => useInfiniteContents(2));

    // stale でもデータは残っているため同期シードされ、フェッチ待ちにならない
    expect(r2.current.isLoading).toBe(false);
    expect(r2.current.products).toHaveLength(2);

    // 背景で windowed revalidation が走る
    await waitFor(() => expect(api.getContents).toHaveBeenCalledWith({ page: 1, pageSize: 2 }));
  });

  // 空リストは窓幅（= 読み込み済み件数）が 0 で作れないが、諦めると
  // 「空のゴミ箱を開く → 作品を削除 → ゴミ箱へ」で永久に空のままになる
  it('空のキャッシュが stale なら1ページ目を取り直す', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([], 1, 0));
    const { result, unmount } = renderHook(() => useInfiniteContents(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.products).toHaveLength(0);
    unmount();

    invalidateCache();
    vi.clearAllMocks();
    vi.mocked(api.getContents).mockResolvedValueOnce(makePage([makeContent(1)], 1, 1));

    const { result: r2 } = renderHook(() => useInfiniteContents(2));

    await waitFor(() => expect(r2.current.products).toHaveLength(1));
    // 窓幅ではなく通常の pageSize で取り直す（page/totalPages も結果で入れ直される）
    expect(api.getContents).toHaveBeenCalledWith({ page: 1, pageSize: 2 });
    expect(r2.current.totalCount).toBe(2);
  });

  it('複数ページ読み込み後に stale マウントしても件数を保ったまま背景更新する（先頭ページ件数に潰れない）', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1), makeContent(2)], 1, 2))
      .mockResolvedValueOnce(makePage([makeContent(3), makeContent(4)], 2, 2));

    const { result, unmount } = renderHook(() => useInfiniteContents(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.products).toHaveLength(4);
    unmount();

    invalidateCache();
    vi.clearAllMocks();
    vi.mocked(api.getContents).mockResolvedValueOnce(
      makePage([makeContent(1), makeContent(2), makeContent(3), makeContent(4)], 1, 2)
    );

    const { result: r2 } = renderHook(() => useInfiniteContents(2));

    // 同期シードで4件のまま（先頭ページの2件やダッシュボード既定の20件に潰れない）
    expect(r2.current.products).toHaveLength(4);

    await waitFor(() => expect(api.getContents).toHaveBeenCalledWith({ page: 1, pageSize: 4 }));
    await waitFor(() => expect(r2.current.products).toHaveLength(4));
  });

  // マイリストに作品を入れた直後の状況。窓が「読み込み済み件数ちょうど」だと
  // 増えた1件が構造的に窓の外へ落ち、リロードするまで出てこない
  it('1ページに満たない一覧が stale なら、読み込み済み件数ではなく1ページ分の窓で取り直す', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce({
      items: [makeContent(1)],
      page: 1,
      pageSize: 3,
      totalCount: 1,
      totalPages: 1
    });
    const { result, unmount } = renderHook(() => useInfiniteContents(3));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    unmount();

    invalidateCache();
    vi.clearAllMocks();
    vi.mocked(api.getContents).mockResolvedValueOnce({
      items: [makeContent(1), makeContent(2)],
      page: 1,
      pageSize: 3,
      totalCount: 2,
      totalPages: 1
    });

    const { result: r2 } = renderHook(() => useInfiniteContents(3));

    await waitFor(() => expect(api.getContents).toHaveBeenCalledWith({ page: 1, pageSize: 3 }));
    await waitFor(() => expect(r2.current.products).toHaveLength(2));
  });

  // 窓を広げても届かない位置に増えた場合は、続きを引ける状態にして渡す
  it('ちょうど1ページ読み込み済みの一覧に1件増えたら hasMore が true になる', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce({
      items: [makeContent(1), makeContent(2)],
      page: 1,
      pageSize: 2,
      totalCount: 2,
      totalPages: 1
    });
    const { result, unmount } = renderHook(() => useInfiniteContents(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasMore).toBe(false);
    unmount();

    invalidateCache();
    vi.clearAllMocks();
    vi.mocked(api.getContents).mockResolvedValueOnce({
      items: [makeContent(1), makeContent(2)],
      page: 1,
      pageSize: 2,
      totalCount: 3,
      totalPages: 2
    });

    const { result: r2 } = renderHook(() => useInfiniteContents(2));

    await waitFor(() => expect(r2.current.totalCount).toBe(3));
    // page/totalPages を据え置くと false のままで、3件目へ永久に辿り着けない
    expect(r2.current.hasMore).toBe(true);
  });

  // ドロワーのヘッダーに出す「N件」の供給元
  it('サーバーが返した totalCount を返す', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(
      makePage([makeContent(1), makeContent(2)], 1, 3)
    );

    const { result } = renderHook(() => useInfiniteContents(2));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.totalCount).toBe(6);
  });

  it('キャッシュヒットで再マウントしても totalCount を保つ', async () => {
    vi.mocked(api.getContents).mockResolvedValueOnce(
      makePage([makeContent(1), makeContent(2)], 1, 3)
    );
    const { result: r1, unmount } = renderHook(() => useInfiniteContents(2));
    await waitFor(() => expect(r1.current.isLoading).toBe(false));
    unmount();

    vi.clearAllMocks();
    const { result: r2 } = renderHook(() => useInfiniteContents(2));

    expect(r2.current.totalCount).toBe(6);
    expect(api.getContents).not.toHaveBeenCalled();
  });

  // ドロワーでタグを連続タップしたときに一覧が何度も取り直されないことの回帰テスト
  it('条件が短時間に連続で変わっても、最後の条件で1回だけフェッチする', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1)], 1, 1))
      .mockResolvedValueOnce(makePage([makeContent(9)], 1, 1));

    const { result, rerender } = renderHook(
      ({ filter }: { filter: FilterState }) => useInfiniteContents(2, '', { filterState: filter }),
      { initialProps: { filter: emptyFilter } }
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    vi.clearAllMocks();

    const finalFilter: FilterState = { ...emptyFilter, includeTags: [1, 2, 3] };
    rerender({ filter: { ...emptyFilter, includeTags: [1] } });
    rerender({ filter: { ...emptyFilter, includeTags: [1, 2] } });
    rerender({ filter: finalFilter });

    // 落ち着くまでは 1 回も飛ばさない（中間状態の 2 リクエストが無駄になる）
    expect(api.getContents).not.toHaveBeenCalled();

    await waitFor(() => expect(api.getContents).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(api.getContents).toHaveBeenCalledWith(expect.objectContaining({ filters: finalFilter }));
  });

  it('cacheKey が変化してキャッシュがない場合、isLoading が true になる', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1)], 1, 1))
      .mockReturnValueOnce(new Promise(() => {})); // 2回目は解決しない

    const { result, rerender } = renderHook(({ q }: { q: string }) => useInfiniteContents(2, q), {
      initialProps: { q: '' }
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // キャッシュのない新しいクエリに切り替え
    rerender({ q: '新しいクエリ' });
    await waitFor(() => expect(result.current.isLoading).toBe(true));
  });

  // 表示のリセットはデバウンス前（requestKey）に紐付ける。フェッチだけを遅らせることで
  // 「押した瞬間から結果が出るまで」ローディング表示（スケルトン）を出し続けられる
  it('条件を変えた瞬間、デバウンス経過を待たずに products が空になり isLoading が true になる', async () => {
    vi.mocked(api.getContents).mockResolvedValue(makePage([makeContent(1)], 1, 1));

    const { result, rerender } = renderHook(({ q }: { q: string }) => useInfiniteContents(2, q), {
      initialProps: { q: '' }
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    vi.clearAllMocks();

    rerender({ q: '新しいクエリ' });

    // デバウンス（250ms）はまだ経過していない＝フェッチは飛んでいないが、表示はもうリセット済み
    expect(api.getContents).not.toHaveBeenCalled();
    expect(result.current.products).toEqual([]);
    expect(result.current.isLoading).toBe(true);
  });

  it('新しい条件がキャッシュ済みなら、デバウンスを待たず即座に products が差し替わる', async () => {
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1)], 1, 1))
      .mockResolvedValueOnce(makePage([makeContent(2)], 1, 1));

    const { result, rerender } = renderHook(({ q }: { q: string }) => useInfiniteContents(2, q), {
      initialProps: { q: '' }
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    rerender({ q: 'test' });
    await waitFor(() => expect(result.current.products[0]?.id).toBe(2));

    // '' はキャッシュ済み。デバウンスを待たずその場で復元されるためスケルトンは出ない
    rerender({ q: '' });
    expect(result.current.products[0]?.id).toBe(1);
    expect(result.current.isLoading).toBe(false);
  });

  it('取得中に条件が変わると、遅れて解決した旧リクエストは products / isLoading を書き換えない', async () => {
    let resolveStale: ((value: ReturnType<typeof makePage>) => void) | undefined;
    vi.mocked(api.getContents)
      .mockResolvedValueOnce(makePage([makeContent(1)], 1, 1))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveStale = resolve;
        })
      )
      .mockResolvedValueOnce(makePage([makeContent(3)], 1, 1));

    const { result, rerender } = renderHook(({ q }: { q: string }) => useInfiniteContents(2, q), {
      initialProps: { q: '' }
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // 旧条件（解決しない）→ 新条件、の順に切り替える
    rerender({ q: '旧' });
    await waitFor(() => expect(api.getContents).toHaveBeenCalledTimes(2), { timeout: 2000 });
    rerender({ q: '新' });
    await waitFor(() => expect(result.current.products[0]?.id).toBe(3), { timeout: 2000 });

    // ここで旧リクエストが解決しても、表示は新条件のまま
    await act(async () => {
      resolveStale?.(makePage([makeContent(2)], 1, 1));
    });
    expect(result.current.products[0]?.id).toBe(3);
    expect(result.current.isLoading).toBe(false);
  });
});

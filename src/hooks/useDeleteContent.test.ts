import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useDeleteContent } from './useDeleteContent';
import { useInfiniteContents } from './useInfiniteContents';
import { clearAllCache, isStale } from './useContentsCache';
import { api } from '../services/api';
import { subscribeContentsDeleted } from '../utils/contentDeletionBus';
import { createMockPurchaseContent } from '../test-utils/mockContent';
import { ApiError } from '../services/apiFetch';

vi.mock('../services/api', () => ({
  api: {
    softDeleteContent: vi.fn(),
    softDeleteContents: vi.fn(),
    getContents: vi.fn()
  }
}));

/**
 * ゴミ箱一覧をキャッシュに載せた状態を作り、そのキャッシュキーを返す。
 * 「/trash を一度開いてから作品一覧へ戻る」＝バグの再現条件そのもの。
 */
async function seedTrashListCache(): Promise<string> {
  vi.mocked(api.getContents).mockResolvedValue({
    items: [createMockPurchaseContent({ id: 99, title: '既にゴミ箱にある作品' })],
    page: 1,
    pageSize: 20,
    totalCount: 1,
    totalPages: 1
  });
  const { result, unmount } = renderHook(() => useInfiniteContents(20, '', { trash: true }));
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  const key = result.current.cacheKey;
  unmount();
  return key;
}

describe('useDeleteContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAllCache();
  });

  it('初期状態: ダイアログは閉じている', () => {
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    expect(result.current.dialogState.open).toBe(false);
    expect(result.current.dialogState.contentId).toBeNull();
    expect(result.current.dialogState.title).toBe('');
  });

  it('openDeleteDialog: ダイアログが開く', () => {
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    act(() => {
      result.current.openDeleteDialog(42, 'テストコンテンツ');
    });
    expect(result.current.dialogState.open).toBe(true);
    expect(result.current.dialogState.contentId).toBe(42);
    expect(result.current.dialogState.title).toBe('テストコンテンツ');
  });

  it('closeDialog: ダイアログが閉じる', () => {
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    act(() => {
      result.current.openDeleteDialog(1, 'タイトル');
    });
    act(() => {
      result.current.closeDialog();
    });
    expect(result.current.dialogState.open).toBe(false);
  });

  it('confirmDelete: api.softDeleteContent を呼ぶ', async () => {
    vi.mocked(api.softDeleteContent).mockResolvedValue(undefined);
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    act(() => {
      result.current.openDeleteDialog(10, 'タイトル');
    });
    await act(async () => {
      await result.current.confirmDelete();
    });
    expect(api.softDeleteContent).toHaveBeenCalledWith(10);
  });

  it('confirmDelete: 成功後に onSuccess が呼ばれる', async () => {
    vi.mocked(api.softDeleteContent).mockResolvedValue(undefined);
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    act(() => {
      result.current.openDeleteDialog(10, 'タイトル');
    });
    await act(async () => {
      await result.current.confirmDelete();
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('confirmDelete: 成功後にダイアログが閉じる', async () => {
    vi.mocked(api.softDeleteContent).mockResolvedValue(undefined);
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    act(() => {
      result.current.openDeleteDialog(10, 'タイトル');
    });
    await act(async () => {
      await result.current.confirmDelete();
    });
    expect(result.current.dialogState.open).toBe(false);
  });

  it('confirmDelete: contentId が null のときは何もしない', async () => {
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    await act(async () => {
      await result.current.confirmDelete();
    });
    expect(api.softDeleteContent).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('handleBatchDelete: api.softDeleteContents を呼ぶ', async () => {
    vi.mocked(api.softDeleteContents).mockResolvedValue(undefined);
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    await act(async () => {
      await result.current.handleBatchDelete([1, 2, 3]);
    });
    expect(api.softDeleteContents).toHaveBeenCalledWith([1, 2, 3]);
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('handleBatchDelete: ids が空のときは何もしない', async () => {
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    await act(async () => {
      await result.current.handleBatchDelete([]);
    });
    expect(api.softDeleteContents).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  // 再生中の作品を削除したらミニプレイヤー（再生キュー）も掃除させるための通知
  it('confirmDelete: 削除した contentId が削除バスへ通知される', async () => {
    vi.mocked(api.softDeleteContent).mockResolvedValue(undefined);
    const listener = vi.fn();
    const unsubscribe = subscribeContentsDeleted(listener);
    const { result } = renderHook(() => useDeleteContent(vi.fn()));
    act(() => {
      result.current.openDeleteDialog(10, 'タイトル');
    });
    await act(async () => {
      await result.current.confirmDelete();
    });
    expect(listener).toHaveBeenCalledWith([10], { permanent: false });
    unsubscribe();
  });

  // 削除した作品はゴミ箱へ移るので、ゴミ箱側のキャッシュを stale にしないと
  // リロードするまで出てこない（onSuccess = refetch は自分のキーしか捨てない）
  it('confirmDelete: 他ページ（ゴミ箱）の一覧キャッシュも stale になる', async () => {
    const trashKey = await seedTrashListCache();
    expect(isStale(trashKey)).toBe(false);

    vi.mocked(api.softDeleteContent).mockResolvedValue(undefined);
    const { result } = renderHook(() => useDeleteContent(vi.fn()));
    act(() => {
      result.current.openDeleteDialog(10, 'タイトル');
    });
    await act(async () => {
      await result.current.confirmDelete();
    });

    expect(isStale(trashKey)).toBe(true);
  });

  it('handleBatchDelete: 他ページ（ゴミ箱）の一覧キャッシュも stale になる', async () => {
    const trashKey = await seedTrashListCache();

    vi.mocked(api.softDeleteContents).mockResolvedValue(undefined);
    const { result } = renderHook(() => useDeleteContent(vi.fn()));
    await act(async () => {
      await result.current.handleBatchDelete([1, 2, 3]);
    });

    expect(isStale(trashKey)).toBe(true);
  });

  it('handleBatchDelete: 削除した contentId 群が削除バスへ通知される', async () => {
    vi.mocked(api.softDeleteContents).mockResolvedValue(undefined);
    const listener = vi.fn();
    const unsubscribe = subscribeContentsDeleted(listener);
    const { result } = renderHook(() => useDeleteContent(vi.fn()));
    await act(async () => {
      await result.current.handleBatchDelete([1, 2, 3]);
    });
    expect(listener).toHaveBeenCalledWith([1, 2, 3], { permanent: false });
    unsubscribe();
  });

  // 断られたら同じダイアログを「削除できません」に切り替える。消えていないので通知も再取得もしない
  it('confirmDelete: アップロード中で断られたら理由をダイアログに出す', async () => {
    vi.mocked(api.softDeleteContent).mockRejectedValueOnce(
      new ApiError(409, '削除できません', { uploading: [{ id: 10, title: 'タイトル' }] })
    );
    const listener = vi.fn();
    const unsubscribe = subscribeContentsDeleted(listener);
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    act(() => {
      result.current.openDeleteDialog(10, 'タイトル');
    });
    await act(async () => {
      await result.current.confirmDelete();
    });
    expect(result.current.dialogState.open).toBe(true);
    expect(result.current.dialogState.blocked).toEqual({
      message: '削除できません',
      titles: ['タイトル']
    });
    expect(listener).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    unsubscribe();
  });

  // 一括のゴミ箱移動は確認を挟まないので、断られたときだけダイアログを開く。選択は残させる（false）
  it('handleBatchDelete: 断られたらダイアログを開いて false を返す', async () => {
    vi.mocked(api.softDeleteContents).mockRejectedValueOnce(
      new ApiError(409, '削除できません', { uploading: [{ id: 2, title: 'B' }] })
    );
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useDeleteContent(onSuccess));
    let done: boolean | undefined;
    await act(async () => {
      done = await result.current.handleBatchDelete([1, 2]);
    });
    expect(done).toBe(false);
    expect(result.current.dialogState.open).toBe(true);
    expect(result.current.dialogState.blocked?.titles).toEqual(['B']);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('handleBatchDelete: 成功したら true を返す', async () => {
    vi.mocked(api.softDeleteContents).mockResolvedValue(undefined);
    const { result } = renderHook(() => useDeleteContent(vi.fn()));
    let done: boolean | undefined;
    await act(async () => {
      done = await result.current.handleBatchDelete([1]);
    });
    expect(done).toBe(true);
  });

  it('confirmDelete: 409 以外の失敗は投げ直す', async () => {
    vi.mocked(api.softDeleteContent).mockRejectedValueOnce(new ApiError(500, 'x'));
    const { result } = renderHook(() => useDeleteContent(vi.fn()));
    act(() => {
      result.current.openDeleteDialog(10, 'タイトル');
    });
    await act(async () => {
      await expect(result.current.confirmDelete()).rejects.toThrow('x');
    });
  });
});

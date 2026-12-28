import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTrashActions } from './useTrashActions';
import { api } from '../services/api';
import { invalidateCache } from './useContentsCache';
import { notifyContentsDeleted } from '../utils/contentDeletionBus';
import { ApiError } from '../services/apiFetch';

vi.mock('../services/api', () => ({
  api: {
    restoreContent: vi.fn().mockResolvedValue(undefined),
    restoreContents: vi.fn().mockResolvedValue(undefined),
    permanentDeleteContent: vi.fn().mockResolvedValue(undefined),
    permanentDeleteContents: vi.fn().mockResolvedValue(undefined)
  }
}));

vi.mock('./useContentsCache', () => ({ invalidateCache: vi.fn() }));
vi.mock('../utils/contentDeletionBus', () => ({ notifyContentsDeleted: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useTrashActions', () => {
  describe('復元', () => {
    it('単一復元は API を呼び、再取得と一覧キャッシュの破棄をする', async () => {
      const onSuccess = vi.fn();
      const { result } = renderHook(() => useTrashActions(onSuccess));

      await act(async () => {
        await result.current.restore(7);
      });

      expect(api.restoreContent).toHaveBeenCalledWith(7);
      // 復元先は作品一覧なので、一覧側のキャッシュを捨てないと戻ってきた作品が出ない
      expect(invalidateCache).toHaveBeenCalled();
      expect(onSuccess).toHaveBeenCalled();
    });

    it('一括復元は確認なしで実行する（失うものが無いため）', async () => {
      const onSuccess = vi.fn();
      const { result } = renderHook(() => useTrashActions(onSuccess));

      await act(async () => {
        await result.current.restoreMany([1, 2]);
      });

      expect(api.restoreContents).toHaveBeenCalledWith([1, 2]);
      expect(invalidateCache).toHaveBeenCalled();
      expect(onSuccess).toHaveBeenCalled();
    });

    it('空配列の一括復元では API を呼ばない', async () => {
      const { result } = renderHook(() => useTrashActions(vi.fn()));
      await act(async () => {
        await result.current.restoreMany([]);
      });
      expect(api.restoreContents).not.toHaveBeenCalled();
    });
  });

  describe('完全削除', () => {
    it('単一は確認ダイアログを開くだけで、まだ削除しない', () => {
      const { result } = renderHook(() => useTrashActions(vi.fn()));

      act(() => {
        result.current.openPermanentDeleteDialog(7, '作品A');
      });

      expect(result.current.dialogState).toEqual({
        open: true,
        ids: [7],
        title: '作品A',
        blocked: null
      });
      expect(api.permanentDeleteContent).not.toHaveBeenCalled();
    });

    it('確認後に単一削除を実行し、再生キューへ削除を伝える', async () => {
      const onSuccess = vi.fn();
      const { result } = renderHook(() => useTrashActions(onSuccess));

      act(() => {
        result.current.openPermanentDeleteDialog(7, '作品A');
      });
      await act(async () => {
        await result.current.confirmPermanentDelete();
      });

      expect(api.permanentDeleteContent).toHaveBeenCalledWith(7);
      // 削除済み作品を再生キューが参照し続けないようにする
      expect(notifyContentsDeleted).toHaveBeenCalledWith([7], { permanent: true });
      expect(result.current.dialogState.open).toBe(false);
      expect(onSuccess).toHaveBeenCalled();
    });

    it('複数選択の確認ダイアログは件数を持つ（タイトルは出さない）', () => {
      const { result } = renderHook(() => useTrashActions(vi.fn()));

      act(() => {
        result.current.openBatchPermanentDeleteDialog([1, 2, 3]);
      });

      expect(result.current.dialogState).toEqual({
        open: true,
        ids: [1, 2, 3],
        title: null,
        blocked: null
      });
    });

    it('確認後に一括削除を実行する', async () => {
      const onSuccess = vi.fn();
      const { result } = renderHook(() => useTrashActions(onSuccess));

      act(() => {
        result.current.openBatchPermanentDeleteDialog([1, 2]);
      });
      await act(async () => {
        await result.current.confirmPermanentDelete();
      });

      expect(api.permanentDeleteContents).toHaveBeenCalledWith([1, 2]);
      expect(notifyContentsDeleted).toHaveBeenCalledWith([1, 2], { permanent: true });
      expect(onSuccess).toHaveBeenCalled();
    });

    // 断られたら同じダイアログを「削除できません」に切り替える。消えていないので通知も再取得もしない
    it('アップロード中で断られたら理由をダイアログに出し、false を返す', async () => {
      vi.mocked(api.permanentDeleteContents).mockRejectedValueOnce(
        new ApiError(409, '削除できません', { uploading: [{ id: 2, title: 'B' }] })
      );
      const onSuccess = vi.fn();
      const { result } = renderHook(() => useTrashActions(onSuccess));
      act(() => {
        result.current.openBatchPermanentDeleteDialog([1, 2]);
      });
      let done: boolean | undefined;
      await act(async () => {
        done = await result.current.confirmPermanentDelete();
      });

      expect(done).toBe(false);
      expect(result.current.dialogState.open).toBe(true);
      expect(result.current.dialogState.blocked).toEqual({
        message: '削除できません',
        titles: ['B']
      });
      expect(notifyContentsDeleted).not.toHaveBeenCalled();
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it('409 以外の失敗は投げ直す', async () => {
      vi.mocked(api.permanentDeleteContent).mockRejectedValueOnce(new ApiError(500, 'x'));
      const { result } = renderHook(() => useTrashActions(vi.fn()));
      act(() => {
        result.current.openPermanentDeleteDialog(7, '作品A');
      });
      await act(async () => {
        await expect(result.current.confirmPermanentDelete()).rejects.toThrow('x');
      });
    });

    it('成功したら true を返す', async () => {
      const { result } = renderHook(() => useTrashActions(vi.fn()));
      act(() => {
        result.current.openPermanentDeleteDialog(7, '作品A');
      });
      let done: boolean | undefined;
      await act(async () => {
        done = await result.current.confirmPermanentDelete();
      });
      expect(done).toBe(true);
    });

    it('キャンセルでは何も削除しない', async () => {
      const { result } = renderHook(() => useTrashActions(vi.fn()));

      act(() => {
        result.current.openPermanentDeleteDialog(7, '作品A');
      });
      act(() => {
        result.current.closeDialog();
      });

      expect(result.current.dialogState.open).toBe(false);
      expect(api.permanentDeleteContent).not.toHaveBeenCalled();
    });

    it('対象が空なら確認ダイアログを開かない', () => {
      const { result } = renderHook(() => useTrashActions(vi.fn()));
      act(() => {
        result.current.openBatchPermanentDeleteDialog([]);
      });
      expect(result.current.dialogState.open).toBe(false);
    });
  });
});

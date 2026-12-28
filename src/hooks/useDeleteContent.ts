import { useState, useCallback } from 'react';
import { api } from '../services/api';
import { invalidateCache } from './useContentsCache';
import { notifyContentsDeleted } from '../utils/contentDeletionBus';
import { runDelete, type DeleteBlocked } from '../utils/deleteBlocked';

interface DialogState {
  open: boolean;
  contentId: number | null;
  title: string;
  /** サーバーに断られた理由。入っていればダイアログは「削除できません」を出す */
  blocked: DeleteBlocked | null;
}

const CLOSED: DialogState = { open: false, contentId: null, title: '', blocked: null };

interface UseDeleteContent {
  dialogState: DialogState;
  openDeleteDialog: (id: number, title: string) => void;
  closeDialog: () => void;
  confirmDelete: () => Promise<void>;
  /** 削除できたら true。断られたら理由のダイアログを開いて false（選択は残す） */
  handleBatchDelete: (ids: number[]) => Promise<boolean>;
}

/**
 * 削除先はゴミ箱なので、ゴミ箱側のキャッシュを stale にしないと
 * 削除した作品がリロードするまで出てこない（`useTrashActions` の復元と対の処理）。
 *
 * `onSuccess`（一覧の refetch）の**後**に呼ぶ。refetch が先に自分のキーを
 * clearCacheKey するため、ここでは他ページのキーだけが stale 対象になり、
 * 呼び出し元ページで再取得が二重に走らない。
 */
function invalidateOtherLists(onSuccess: () => void): void {
  onSuccess();
  invalidateCache();
}

export function useDeleteContent(onSuccess: () => void): UseDeleteContent {
  const [dialogState, setDialogState] = useState<DialogState>(CLOSED);

  const openDeleteDialog = useCallback((id: number, title: string) => {
    setDialogState({ open: true, contentId: id, title, blocked: null });
  }, []);

  const closeDialog = useCallback(() => {
    setDialogState((s) => ({ ...s, open: false }));
  }, []);

  const confirmDelete = useCallback(async () => {
    const id = dialogState.contentId;
    if (id === null) return;
    const blocked = await runDelete(() => api.softDeleteContent(id));
    if (blocked) {
      setDialogState((s) => ({ ...s, blocked }));
      return;
    }
    // 再生キュー等の常駐機能に削除を伝える（削除済み作品を参照し続けないため）
    notifyContentsDeleted([id], { permanent: false });
    setDialogState(CLOSED);
    invalidateOtherLists(onSuccess);
  }, [dialogState.contentId, onSuccess]);

  const handleBatchDelete = useCallback(
    async (ids: number[]) => {
      if (ids.length === 0) return true;
      const blocked = await runDelete(() => api.softDeleteContents(ids));
      if (blocked) {
        // 一括は確認を挟まないので、断られたときだけダイアログを開く
        setDialogState({ ...CLOSED, open: true, blocked });
        return false;
      }
      notifyContentsDeleted(ids, { permanent: false });
      invalidateOtherLists(onSuccess);
      return true;
    },
    [onSuccess]
  );

  return { dialogState, openDeleteDialog, closeDialog, confirmDelete, handleBatchDelete };
}

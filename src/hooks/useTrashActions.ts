import { useState, useCallback } from 'react';
import { api } from '../services/api';
import { invalidateCache } from './useContentsCache';
import { notifyContentsDeleted } from '../utils/contentDeletionBus';
import { runDelete, type DeleteBlocked } from '../utils/deleteBlocked';

interface DialogState {
  open: boolean;
  /** 削除対象。単一メニュー経由なら1件、選択モード経由なら複数 */
  ids: number[];
  /** 単一なら作品名、複数なら null（件数で見せる） */
  title: string | null;
  /** サーバーに断られた理由。入っていればダイアログは「削除できません」を出す */
  blocked: DeleteBlocked | null;
}

const CLOSED: DialogState = { open: false, ids: [], title: null, blocked: null };

interface UseTrashActions {
  dialogState: DialogState;
  restore: (id: number) => Promise<void>;
  restoreMany: (ids: number[]) => Promise<void>;
  openPermanentDeleteDialog: (id: number, title: string) => void;
  openBatchPermanentDeleteDialog: (ids: number[]) => void;
  closeDialog: () => void;
  /** 削除できたら true。断られたら理由をダイアログに出して false（選択は残す） */
  confirmPermanentDelete: () => Promise<boolean>;
}

/**
 * ゴミ箱の復元 / 完全削除をまとめるフック（`useDeleteContent` と同型）。
 *
 * 復元は確認を挟まない（失うものが無く、もう一度削除すればよい）。完全削除は
 * ファイルごと消えて取り返しがつかないので必ず確認ダイアログを通す。
 *
 * @param onSuccess 実行後の再取得。ゴミ箱一覧の refetch を渡す
 */
export function useTrashActions(onSuccess: () => void): UseTrashActions {
  const [dialogState, setDialogState] = useState<DialogState>(CLOSED);

  // 復元先は作品一覧なので、一覧側のキャッシュを捨てないと戻ってきた作品が出ない
  const finishRestore = useCallback(() => {
    invalidateCache();
    onSuccess();
  }, [onSuccess]);

  const restore = useCallback(
    async (id: number) => {
      await api.restoreContent(id);
      finishRestore();
    },
    [finishRestore]
  );

  const restoreMany = useCallback(
    async (ids: number[]) => {
      if (ids.length === 0) return;
      await api.restoreContents(ids);
      finishRestore();
    },
    [finishRestore]
  );

  const openPermanentDeleteDialog = useCallback((id: number, title: string) => {
    setDialogState({ open: true, ids: [id], title, blocked: null });
  }, []);

  const openBatchPermanentDeleteDialog = useCallback((ids: number[]) => {
    if (ids.length === 0) return;
    setDialogState({ open: true, ids, title: null, blocked: null });
  }, []);

  const closeDialog = useCallback(() => {
    setDialogState((s) => ({ ...s, open: false }));
  }, []);

  const confirmPermanentDelete = useCallback(async () => {
    const { ids } = dialogState;
    if (ids.length === 0) return true;
    const blocked = await runDelete(() =>
      ids.length === 1 ? api.permanentDeleteContent(ids[0]) : api.permanentDeleteContents(ids)
    );
    if (blocked) {
      setDialogState((s) => ({ ...s, blocked }));
      return false;
    }
    // 再生キュー等の常駐機能に削除を伝える（削除済み作品を参照し続けないため）
    notifyContentsDeleted(ids, { permanent: true });
    setDialogState(CLOSED);
    onSuccess();
    return true;
  }, [dialogState, onSuccess]);

  return {
    dialogState,
    restore,
    restoreMany,
    openPermanentDeleteDialog,
    openBatchPermanentDeleteDialog,
    closeDialog,
    confirmPermanentDelete
  };
}

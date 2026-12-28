import { useCallback, useState } from 'react';
import { useMasterDialogAction } from '@/hooks/useMasterDialogAction';
import type { MasterActionOptions } from '@/hooks/useMasterDialogAction';
import type {
  MasterDialogActions,
  MasterDialogMenuItem
} from '@/components/master/MasterDialogFooter/types';

/** 「⋯」メニューの項目を組み立てるときに使える、編集ダイアログ側の操作 */
export interface MasterEditControls {
  /** 編集ダイアログを閉じる。統合・視聴制限など別のダイアログへ移る操作は、これを呼んでから開く */
  closeEdit: () => void;
  /**
   * 廃止・有効化/無効化のようにその場で実行する操作を包む。失敗は削除と同じ `actions.error` に出る。
   * 成功（true）のときだけ `closeEdit()` を呼ぶのはメニュー項目側の役割
   */
  run: (fn: () => Promise<unknown>, options?: MasterActionOptions) => Promise<boolean>;
}

interface Options<T> {
  /** 削除の実行。確認で「削除する」を押したときに、編集中の行で呼ばれる */
  deleteFn: (item: T) => Promise<unknown>;
  /** 削除できない理由（使用中など）。あれば削除は無効になり、この文を見せる。編集対象の行から計算する */
  deleteReason?: (item: T) => string | undefined;
  /** 失敗が Error 以外のときの文言。既定は「削除に失敗しました」 */
  deleteFallback?: string;
  /** 409 の detail から文を組み立てるなど、失敗の文言を自前で作る。渡すと message・deleteFallback より優先 */
  deleteErrorMessage?: (err: unknown) => string;
  /** 「⋯」に並べる削除以外の操作。返す項目が 1 件以上なら「⋯」、無ければ削除ボタンの直置き */
  menu?: (item: T, controls: MasterEditControls) => ReadonlyArray<MasterDialogMenuItem>;
}

/** `DeleteConfirmDialog` へそのまま渡せる開閉と確認の実行 */
interface DeleteConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<void>;
}

/**
 * マスタ一覧の「行を押して編集ダイアログを開き、削除などの操作はダイアログの中から行う」画面の共通の状態。
 *
 * - 編集: `openEdit(行)` / `closeEdit()`。どちらも参照不変なので、memo した Row 部品へそのまま渡せる。
 *   別の行を開いたとき、前の操作の失敗は持ち越さない
 * - 削除: ダイアログ内の「削除」で確認（`deleteConfirm`。編集の上に重なり、編集は開いたまま）。
 *   確認で「削除する」→ 成功で確認も編集も閉じる / 失敗は編集ダイアログの `actions.error`。
 *   確認を Escape / キャンセルで閉じても編集は開いたままで、入力も残る
 * - `editActions`: 編集ダイアログの `actions` へそのまま渡す（編集中でなければ undefined）
 *
 * 呼び出し側の残り: 保存成功時に `closeEdit()`、`DeleteConfirmDialog` へ
 * `{...deleteConfirm}` + `entityName`（+ 必要なら `usageCount` / `description`）を渡す。
 */
export function useMasterEditDelete<T>({
  deleteFn,
  deleteReason,
  deleteFallback = '削除に失敗しました',
  deleteErrorMessage,
  menu
}: Options<T>) {
  const [editTarget, setEditTarget] = useState<T | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<T | null>(null);
  const { error, run, clearError } = useMasterDialogAction();

  const openEdit = useCallback(
    (item: T) => {
      clearError();
      setEditTarget(item);
    },
    [clearError]
  );

  const closeEdit = useCallback(() => setEditTarget(null), []);

  // 確認は押した時点で閉じる（DeleteConfirmDialog の仕様）。対象は呼ばれた時点のものを使う
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await run(() => deleteFn(deleteTarget), {
      fallback: deleteFallback,
      toMessage: deleteErrorMessage
    });
    if (ok) setEditTarget(null);
  };

  const deleteConfirm: DeleteConfirmProps = {
    open: deleteTarget !== null,
    onOpenChange: (open) => {
      if (!open) setDeleteTarget(null);
    },
    onConfirm: confirmDelete
  };

  const editActions: MasterDialogActions | undefined =
    editTarget === null
      ? undefined
      : {
          delete: {
            onDelete: () => setDeleteTarget(editTarget),
            disabledReason: deleteReason?.(editTarget)
          },
          menu: menu?.(editTarget, { closeEdit, run }),
          error
        };

  return { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm };
}

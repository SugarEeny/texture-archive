import type { LucideIcon } from 'lucide-react';

/** 編集ダイアログの「⋯」メニューに並べる操作 1 件 */
export interface MasterDialogMenuItem {
  label: string;
  icon?: LucideIcon;
  /**
   * 選ばれたとき。メニューは閉じる。統合など別のダイアログへ移る操作は、
   * 編集ダイアログを閉じてから開くところまでを呼び出し側（ページ）が決める
   */
  onSelect: () => void;
  /**
   * 今は実行できない理由（自分自身の無効化など）。あれば項目は無効になり、この文を項目の中に見せる。
   * 無効の見せ方は削除の `disabledReason` と同じ（選べるが何も起きず、メニューも閉じない）
   */
  disabledReason?: string;
}

/** 編集ダイアログの削除操作 */
export interface MasterDialogDelete {
  onDelete: () => void;
  /** 削除できない理由。あれば削除は無効になり、この文を見せる（`masterDeleteReason` 等で作る） */
  disabledReason?: string;
}

/**
 * マスタの編集ダイアログが持つ「保存・キャンセル以外の操作」。ラベル・可否・実行はページが決め、
 * フォーム部品は素通しでフッターへ渡す。
 * - `menu` が 1 件以上: 「⋯」に全操作を並べ、削除は区切り線の下
 * - `menu` が無い / 空: 削除ボタンを直置き
 */
export interface MasterDialogActions {
  delete?: MasterDialogDelete;
  menu?: ReadonlyArray<MasterDialogMenuItem>;
  /** 操作の失敗理由。フッターの上に role=alert で出す（`useMasterDialogAction` の `error`） */
  error?: string | null;
}

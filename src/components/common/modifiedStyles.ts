/**
 * 「変更あり / 未保存」を示すクラス（docs/design_system.md §1.4）。
 *
 * **警告は枠に置く。** アクセント（`--primary`）は「選択中・押せる」を意味しており、
 * 面に置かれる。同じ暖色帯で意味が混ざらないよう、警告は枠と文字だけを担当する。
 * 面を塗るのは `MODIFIED_PANEL` の確認モーダルのように、警告そのものが主役の場所だけ。
 *
 * 「どのフィールドが変わったか」の判定は既に3つの Edit フックへ集約されている
 * （`useEditPurchaseForm` / `useEditSubscriptionForm` / `useEditSocialMediaForm` が
 * `modifiedFields: Set<...>` を返し、master 系は `isDirty(field.key)`）。
 * ここが受け持つのは**色だけ**で、判定は持ち込まない。
 *
 * これを作るまで、同一のクラス列が15箇所に直書きされていた。
 */

/** 入力欄の枠。フォーカス時も警告色を保つ（フォーカスで「変更あり」が消えては困る） */
export const MODIFIED_INPUT =
  'border-warning focus-visible:border-warning focus-visible:outline-warning';

/** 枠だけの版。SelectTrigger など focus-visible を自前で持つ要素向け */
export const MODIFIED_BORDER = 'border-warning';

/** 見出し・フィールドラベルの文字。非変更時は呼び出し側で muted-foreground を当てる */
export const MODIFIED_TEXT = 'text-warning';

/** 確認モーダルの警告パネル。ここだけは警告が主役なので面を塗ってよい */
export const MODIFIED_PANEL = 'border border-warning/50 bg-warning-soft';

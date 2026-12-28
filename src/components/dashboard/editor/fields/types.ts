import type { DashboardWidget } from '../../../../types/dashboard';

/**
 * ウィジェット種別ごとの設定フォームが共通で受け取るもの。
 * `onPatch` はそのウィジェット固有のキーだけを差分で渡す（書き戻しは SelectionPanel が持つ）。
 *
 * **`Partial<W>` で受ける**（`Record<string, unknown>` ではない）: 緩いままだとキーを
 * 打ち間違えても通り、保存されないまま静かに無視される。
 *
 * 値の側は完全には縛れない — ChoiceCardGroup の `onChange` が `(v: string) => void` なので、
 * 呼び出し側で `v as ...` の言い切りが要る。そのキャストを空手形にしないため、
 * **選択肢の定数を `satisfies` でウィジェットの型に突き合わせておく**こと。
 * そうすればラジオが返し得る値は必ず正しい候補のどれかになり、キャストが構造的に裏付けられる。
 */
export interface WidgetFieldsPropsFor<W extends DashboardWidget> {
  widget: W;
  onPatch: (patch: Partial<W>) => void;
}

export type WidgetFieldsProps = WidgetFieldsPropsFor<DashboardWidget>;

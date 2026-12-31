/**
 * マスタ管理一覧（クリエイター / 出版社 / シリーズ / プラットフォーム / サブスクプラン / サブスク契約 /
 * タグ）の複数条件絞り込みで共有する型定義。
 *
 * 画面ごとの条件定義（MasterFilterDef の配列）は各画面側で宣言し、共通のドロワー・チップ・フックが
 * この型を介して処理する。UI・フック・画面ごとの定義本体は後続の実装で追加する。
 */

/** 条件の種類。UI・判定ロジック双方の分岐キーになる */
export type MasterFilterKind = 'multi' | 'presence' | 'choice' | 'range' | 'only';

/**
 * 条件キーごとに保持する「現在の指定値」。
 * id はすべて文字列に揃える（数値 id を持つエンティティは String() 化して格納する）。
 */
export type MasterFilterValue =
  | {
      kind: 'multi';
      /** 含む。既定はどれかに当たれば一致（OR） */
      ids: readonly string[];
      /** 除外。どれか 1 つに当たれば外す（match は効かない）。空なら持たない */
      excludeIds?: readonly string[];
      /** 'and' なら ids をすべて持つ行だけ一致。候補を選ぶ前に切り替えられるよう、ids が空でも保つ */
      match?: 'and';
    }
  | { kind: 'presence'; value: 'yes' | 'no' }
  | { kind: 'choice'; value: string }
  | { kind: 'range'; min: number | null; max: number | null }
  | { kind: 'only' };

export type MultiFilterValue = Extract<MasterFilterValue, { kind: 'multi' }>;

/** multi の候補を足す先 */
export type MultiFilterMode = 'include' | 'exclude';

/**
 * キーが存在しない = その条件は未指定（効いていない）。
 * 例外は match だけが残った multi で、効いているかは isEffectiveFilterValue で見る
 */
export type MasterFilterValues = Readonly<Record<string, MasterFilterValue>>;

/** multi / choice の選択肢 */
export interface FilterOption {
  id: string;
  label: string;
  /** 候補の分類（multi の groups の id） */
  groupId?: string;
}

/**
 * 画面ごとに宣言する条件定義。item から判定に使う値を取り出す関数群を持つ。
 * key は values / チップ表示のキーとして使う一意な文字列。
 */
export type MasterFilterDef<T> =
  | {
      kind: 'multi';
      key: string;
      label: string;
      options: readonly FilterOption[];
      resolveLabel(id: string): string | null;
      valuesOf(item: T): readonly string[];
      /** 検索欄を付け、候補を高さの決まった箱に入れる。件数が増えていく条件は必ず true にする */
      searchable?: boolean;
      /** 候補の分類。渡すと箱の上にタブを出し、options の groupId で絞れる（searchable のときだけ） */
      groups?: readonly FilterOption[];
      /** 「OR / AND」を出すか。1 件が複数の値を持つ条件だけ true（値が 1 つなら AND は常に 0 件） */
      allowMatchAll?: boolean;
      /**
       * ラベル解決元（マスタ一覧）の取得が完了しているか。既定 true。
       * false の間は resolveLabel が null を返しても「削除済み」と判定しない
       * （取得前に選択中の全件が一瞬「削除済み」に見えるのを防ぐ）
       */
      labelsReady?: boolean;
    }
  | {
      kind: 'presence';
      key: string;
      label: string;
      has(item: T): boolean;
    }
  | {
      kind: 'choice';
      key: string;
      label: string;
      options: readonly FilterOption[];
      valueOf(item: T): string | null;
    }
  | {
      kind: 'range';
      key: string;
      label: string;
      unit: string;
      valueOf(item: T): number | null;
      /** チップ表示用の値の整形。既定は `${n}${unit}`（金額なら `¥1,000` 形式を画面側で渡す） */
      formatValue?(value: number): string;
    }
  | {
      kind: 'only';
      key: string;
      label: string;
      test(item: T): boolean;
    };

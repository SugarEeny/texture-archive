export type TextField = {
  kind: 'text';
  key: string;
  label: string;
  placeholder?: string;
  required?: boolean;
};

/**
 * 複数行テキスト（説明文など）。値は改行を含む文字列のまま mapToSubmit に渡る（trim は呼び出し側）。
 * 必須判定・dirty・リセットは text と同じ。`field-sizing-content` で伸びるので上限高さを超えるとスクロールする
 */
export type TextareaField = {
  kind: 'textarea';
  key: string;
  label: string;
  placeholder?: string;
  /** 初期の表示行数（最小高さ）。省略時は textarea 既定の最小高さ */
  rows?: number;
  maxLength?: number;
  required?: boolean;
};

/** text と同じ入力だが値をマスクする。編集時の「変更しないなら空のまま」運用に使う */
export type PasswordField = {
  kind: 'password';
  key: string;
  label: string;
  placeholder?: string;
  required?: boolean;
};

export type SelectField = {
  kind: 'select';
  key: string;
  label: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  /** 未選択のときに出す文言。`required` の select では必ず付けること（空の箱になるため） */
  placeholder?: string;
  widthClass?: string;
  /**
   * **`required` は「既定値を入れず利用者に選ばせる」意味**（未選択なら保存不可）。
   * options をマスタの非同期取得後に組み立てる場合は必ずこちら
   * （初期化時の options は空配列なので、先頭を既定にすると未選択と区別できなくなる）。
   *
   * 省略時は**先頭の選択肢が既定値**になる（`PlatformFormDialog` の種別のように、
   * 既定があって当然の欄向け）。
   */
  required?: boolean;
  /**
   * 今は変えられない理由（自分自身の権限など）。あれば select は無効になり、この文を欄の下に見せる。
   * 値は initialValues のまま保存データへ載る（変えられないだけで、送らないわけではない）
   */
  disabledReason?: string;
  /**
   * 他の欄が `equals` の値のときだけこの欄を出す（例: 種別が subscription のときだけ「請求の区切り」）。
   * 隠れている間も**値は保持して mapToSubmit に渡る**（PUT は部分更新で、種別を変えた後も設定を残すため）。
   * 一方、隠れている欄は `required` の判定から外れる
   */
  visibleWhen?: { key: string; equals: string };
};

/** `visibleWhen` を満たす（または条件が無い）欄か。values は {@link FieldsState} 相当 */
export function isFieldVisible(
  field: FieldDef,
  values: Record<string, string | number | null>
): boolean {
  if (field.kind !== 'select' || !field.visibleWhen) return true;
  return String(values[field.visibleWhen.key] ?? '') === field.visibleWhen.equals;
}

/**
 * `select` と同じく値は1つだが、候補を**検索で絞り込める**もの。
 * 候補が多くてスクロールでは探せない欄（100件規模のプラン一覧など）に使う。
 *
 * ラベルに検索したい語を含めておくのが要点で、`プラン: 岡田玲奈 / アーリーアクセス` の形なら
 * 作者名で打つだけで「クリエイターで絞る」がフィールド1つで満たせる。
 */
export type SearchableSelectField = {
  kind: 'searchableSelect';
  key: string;
  label: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  placeholder?: string;
  /** 意味は {@link SelectField.required} と同じ（既定値を入れず選ばせる） */
  required?: boolean;
};

export type NumberField = {
  kind: 'number';
  key: string;
  label: string;
  placeholder?: string;
  min?: number;
  /** required=true かつ minExclusive=true: Number(value) > min を必須条件とする */
  minExclusive?: boolean;
  widthClass?: string;
  required?: boolean;
};

/**
 * ネイティブの `<input type='date'>`。値は **`YYYY-MM-DD` 文字列**をそのまま持つ
 * （タイムゾーンを持たないカレンダー日。ISO instant へは変換しない）。
 *
 * - `initialValues` にも `YYYY-MM-DD` を渡すこと。ISO instant を渡すと
 *   ブラウザ側の値サニタイズで入力欄だけが空になり、state と表示がずれる
 * - `placeholder` は持たない（日付入力はブラウザが `年/月/日` を出すため無視される）
 */
export type DateField = {
  kind: 'date';
  key: string;
  label: string;
  required?: boolean;
};

export type AsyncSelectField = {
  kind: 'asyncSelect';
  key: string;
  label: string;
  options: ReadonlyArray<{ id: number; name: string }>;
  placeholder?: string;
  required?: boolean;
};

export type IconPickerField = {
  kind: 'iconPicker';
  key: string;
  label: string;
  /** initialValues からアイコン URL を計算。removeIcon=true の場合は null を返すべき */
  resolveCurrentIconUrl: (initialValues: Record<string, unknown>) => string | null;
  required?: boolean;
};

export type FieldDef =
  | TextField
  | TextareaField
  | PasswordField
  | NumberField
  | DateField
  | SelectField
  | SearchableSelectField
  | AsyncSelectField
  | IconPickerField;

/** 欄を横に並べる 1 行。`EntityFormDialog` の `rows` に渡す */
export interface FieldRow {
  /** 横に並べる欄の key。描く順は fields の順。fields に無い key は無視する */
  keys: readonly string[];
  /** grid の列。静的な Tailwind 文字列で書く（テンプレートで組み立てない = JIT が拾えない） */
  gridClass: string;
  /** 欄ごとのセルの追加クラス（col-span など） */
  cellClass?: Partial<Record<string, string>>;
}

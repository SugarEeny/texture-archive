import type {
  MasterFilterDef,
  MasterFilterValue,
  MasterFilterValues,
  MultiFilterMode,
  MultiFilterValue
} from './types';

/** 適用中チップ1件（表示専用。UI 側はこの label をそのまま出す） */
export interface FilterChip {
  key: string;
  label: string;
  /** 除外のチップ（赤で出し、外すと除外だけが消える）。同じ key の含むのチップと並ぶことがある */
  exclude?: true;
}

/** ドロワーの「適用中」のチップ1件。multi は候補ごとに分け、1 つずつ外せるようにする */
export interface SelectedChip {
  /** React key 用（一意） */
  key: string;
  /** 条件（def）の key */
  filterKey: string;
  label: string;
  tone: 'default' | 'exclude' | 'missing';
  /** ✕ ボタンの aria-label */
  removeLabel: string;
  /** multi の候補のときだけ。無ければ条件ごと外す */
  option?: { id: string; mode: MultiFilterMode };
}

/** multi の候補選択肢を表示用に整形した1件 */
export interface OptionView {
  id: string;
  label: string;
  missing: boolean;
  groupId?: string;
}

/**
 * defs（画面ごとの条件定義）と values（現在の指定値）から適用中チップの文言を組み立てる。
 * def の無いキー・kind が食い違う値は applyMasterFilters と同じく素通し（チップを出さない）。
 */
export function buildFilterChips<T>(
  defs: readonly MasterFilterDef<T>[],
  values: MasterFilterValues
): FilterChip[] {
  const chips: FilterChip[] = [];
  for (const def of defs) {
    const value = values[def.key];
    if (value === undefined || value.kind !== def.kind) continue;
    if (def.kind === 'multi') {
      if (value.kind === 'multi') chips.push(...buildMultiChips(def, value));
      continue;
    }
    chips.push({ key: def.key, label: buildChipLabel(def, value) });
  }
  return chips;
}

/** ドロワーの上に出す「適用中」のチップ。一覧の上のチップ（buildFilterChips）と違い、候補ごとに 1 件 */
export function buildSelectedChips<T>(
  defs: readonly MasterFilterDef<T>[],
  values: MasterFilterValues
): SelectedChip[] {
  return defs.flatMap((def): SelectedChip[] => {
    const value = values[def.key];
    if (value === undefined || value.kind !== def.kind) return [];
    if (def.kind !== 'multi') {
      const label = buildChipLabel(def, value);
      const removeLabel = `「${label}」を外す`;
      return [{ key: def.key, filterKey: def.key, label, tone: 'default', removeLabel }];
    }
    if (value.kind !== 'multi') return [];
    const chip = (id: string, mode: MultiFilterMode): SelectedChip => {
      const option = resolveMultiLabel(def, id);
      const label = `${def.label}${mode === 'exclude' ? ' 除外' : ''}: ${option.label}`;
      return {
        key: `${def.key}:${mode}:${id}`,
        filterKey: def.key,
        label,
        tone: mode === 'exclude' ? 'exclude' : option.missing ? 'missing' : 'default',
        removeLabel: `「${label}」を外す`,
        option: { id, mode }
      };
    };
    return [
      ...value.ids.map((id) => chip(id, 'include')),
      ...(value.excludeIds ?? []).map((id) => chip(id, 'exclude'))
    ];
  });
}

type MultiFilterDef<T> = Extract<MasterFilterDef<T>, { kind: 'multi' }>;

/** multi は含む・除外で最大 2 件。選んでいない側（match だけの値も）はチップにしない */
function buildMultiChips<T>(def: MultiFilterDef<T>, value: MultiFilterValue): FilterChip[] {
  const labelsOf = (ids: readonly string[]) => ids.map((id) => resolveMultiLabel(def, id).label);
  const { ids, excludeIds = [], match } = value;
  const chips: FilterChip[] = [];
  if (ids.length > 0) {
    const joined = labelsOf(ids).join(match === 'and' ? ' かつ ' : '・');
    chips.push({ key: def.key, label: `${def.label}: ${joined}` });
  }
  if (excludeIds.length > 0) {
    const label = `${def.label} 除外: ${labelsOf(excludeIds).join('・')}`;
    chips.push({ key: def.key, label, exclude: true });
  }
  return chips;
}

function buildChipLabel<T>(
  def: Exclude<MasterFilterDef<T>, { kind: 'multi' }>,
  value: MasterFilterValue
): string {
  switch (def.kind) {
    case 'presence': {
      if (value.kind !== 'presence') return def.label;
      return `${def.label}${value.value === 'yes' ? 'あり' : 'なし'}`;
    }
    case 'choice': {
      if (value.kind !== 'choice') return def.label;
      const optionLabel = def.options.find((option) => option.id === value.value)?.label;
      return `${def.label}: ${optionLabel ?? value.value}`;
    }
    case 'range': {
      if (value.kind !== 'range') return def.label;
      return `${def.label}: ${formatRange(def, value)}`;
    }
    case 'only':
      return def.label;
    default: {
      const _exhaustive: never = def;
      return _exhaustive;
    }
  }
}

/**
 * multi の1 id をラベル解決する。labelsReady=false の間は resolveLabel が引けなくても
 * 「削除済み」と判定せず「…」を返す（マスタ取得前に選択中の全件が一瞬削除済みに見えるのを防ぐ）。
 */
function resolveMultiLabel<T>(
  def: MultiFilterDef<T>,
  id: string
): { label: string; missing: boolean } {
  const resolved = def.resolveLabel(id);
  if (resolved !== null) return { label: resolved, missing: false };
  if (def.labelsReady === false) return { label: '…', missing: false };
  return { label: `削除済み(#${id})`, missing: true };
}

/**
 * multi の候補（def.options）と現在の選択中 id をマージする。候補は順序を保ったまま全件返し、
 * 候補に無い選択中 id は resolveLabel で解決して末尾に付ける（削除済みの選択肢を表示に残すため）。
 */
export function mergeSelectedOptions<T>(
  def: MultiFilterDef<T>,
  selectedIds: readonly string[]
): OptionView[] {
  const optionIds = new Set(def.options.map((option) => option.id));
  const fromOptions: OptionView[] = def.options.map((option) => ({
    id: option.id,
    label: option.label,
    missing: false,
    groupId: option.groupId
  }));
  const extra: OptionView[] = selectedIds
    .filter((id) => !optionIds.has(id))
    .map((id) => ({ id, ...resolveMultiLabel(def, id) }));
  return [...fromOptions, ...extra];
}

function formatRange<T>(
  def: Extract<MasterFilterDef<T>, { kind: 'range' }>,
  value: { min: number | null; max: number | null }
): string {
  const format = def.formatValue ?? ((n: number) => `${n}${def.unit}`);
  if (value.min !== null && value.max !== null) return `${format(value.min)}〜${format(value.max)}`;
  if (value.min !== null) return `${format(value.min)}〜`;
  if (value.max !== null) return `〜${format(value.max)}`;
  return ''; // 両端 null は setMasterFilterValue が弾く想定だが、型上は起こり得るため空文字で退避
}

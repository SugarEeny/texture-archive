import type { MasterFilterDef, MasterFilterValue, MasterFilterValues } from './types';

/** 適用中チップ1件（表示専用。UI 側はこの label をそのまま出す） */
export interface FilterChip {
  key: string;
  label: string;
}

/** multi の候補選択肢を表示用に整形した1件 */
export interface OptionView {
  id: string;
  label: string;
  missing: boolean;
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
    chips.push({ key: def.key, label: buildChipLabel(def, value) });
  }
  return chips;
}

type MultiFilterDef<T> = Extract<MasterFilterDef<T>, { kind: 'multi' }>;

function buildChipLabel<T>(def: MasterFilterDef<T>, value: MasterFilterValue): string {
  switch (def.kind) {
    case 'multi': {
      if (value.kind !== 'multi') return def.label;
      const labels = value.ids.map((id) => resolveMultiLabel(def, id).label);
      return `${def.label}: ${labels.join('・')}`;
    }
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
    missing: false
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

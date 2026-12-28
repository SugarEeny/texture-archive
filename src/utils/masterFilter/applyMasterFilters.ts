import type { MasterFilterDef, MasterFilterValue, MasterFilterValues } from './types';

/**
 * 画面ごとの条件定義（defs）と現在の指定値（values）から items を絞り込む。
 * セクション間（defs の各キー）は AND、multi 内は OR。
 * values に対応する def が無い / kind が食い違うキーは無視（素通し）する。
 */
export function applyMasterFilters<T>(
  items: readonly T[],
  defs: readonly MasterFilterDef<T>[],
  values: MasterFilterValues
): readonly T[] {
  const activeDefs = defs.filter((def) => {
    const value = values[def.key];
    return value !== undefined && value.kind === def.kind;
  });
  if (activeDefs.length === 0) {
    return items;
  }

  // 条件ごとの述語（multi の Set 化など）は行数分ではなく条件数分だけ組み立てれば足りる
  const predicates = activeDefs.map((def) => buildPredicate(def, values[def.key]));
  return items.filter((item) => predicates.every((predicate) => predicate(item)));
}

/**
 * key の値を正規化して更新する。「キーがある = 条件が効いている」を常に成り立たせるため、
 * null・空の multi（ids 0件）・両端 null の range はキーごと消す。元オブジェクトは変更しない。
 */
export function setMasterFilterValue(
  values: MasterFilterValues,
  key: string,
  value: MasterFilterValue | null
): MasterFilterValues {
  const shouldClear =
    value === null ||
    (value.kind === 'multi' && value.ids.length === 0) ||
    (value.kind === 'range' && value.min === null && value.max === null);

  if (shouldClear) {
    if (!(key in values)) return values;
    const next: Record<string, MasterFilterValue> = { ...values };
    delete next[key];
    return next;
  }

  return { ...values, [key]: value };
}

/** 効いている条件の数（= キーの数）を返す */
export function countActiveFilters(values: MasterFilterValues): number {
  return Object.keys(values).length;
}

/**
 * 1 条件分の判定関数を組み立てる。multi の Set 化のような「条件ごとに1回でよい」準備を
 * ここで済ませ、返す述語は各行の判定だけを行う（行数分ではなく条件数分しか準備しない）。
 */
function buildPredicate<T>(
  def: MasterFilterDef<T>,
  value: MasterFilterValue
): (item: T) => boolean {
  switch (def.kind) {
    case 'multi': {
      if (value.kind !== 'multi') return () => true;
      const ids = new Set(value.ids);
      return (item) => def.valuesOf(item).some((id) => ids.has(id));
    }
    case 'presence': {
      if (value.kind !== 'presence') return () => true;
      const expectHas = value.value === 'yes';
      return (item) => def.has(item) === expectHas;
    }
    case 'choice': {
      if (value.kind !== 'choice') return () => true;
      return (item) => def.valueOf(item) === value.value;
    }
    case 'range': {
      if (value.kind !== 'range') return () => true;
      const { min, max } = value;
      return (item) => {
        const v = def.valueOf(item);
        if (v === null) return false;
        if (min !== null && v < min) return false;
        if (max !== null && v > max) return false;
        return true;
      };
    }
    case 'only':
      return (item) => def.test(item);
    default: {
      const _exhaustive: never = def;
      return _exhaustive;
    }
  }
}

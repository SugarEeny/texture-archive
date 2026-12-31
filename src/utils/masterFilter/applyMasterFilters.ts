import type {
  MasterFilterDef,
  MasterFilterValue,
  MasterFilterValues,
  MultiFilterMode
} from './types';

/**
 * 画面ごとの条件定義（defs）と現在の指定値（values）から items を絞り込む。
 * セクション間（defs の各キー）は AND、multi 内は OR（match が and なら AND）。除外は常にどれかで外す。
 * values に対応する def が無い / kind が食い違うキーは無視（素通し）する。
 */
export function applyMasterFilters<T>(
  items: readonly T[],
  defs: readonly MasterFilterDef<T>[],
  values: MasterFilterValues
): readonly T[] {
  const activeDefs = defs.filter((def) => {
    const value = values[def.key];
    return value !== undefined && value.kind === def.kind && isEffectiveFilterValue(value);
  });
  if (activeDefs.length === 0) {
    return items;
  }

  // 条件ごとの述語（multi の Set 化など）は行数分ではなく条件数分だけ組み立てれば足りる
  const predicates = activeDefs.map((def) => buildPredicate(def, values[def.key]));
  return items.filter((item) => predicates.every((predicate) => predicate(item)));
}

/** 値が実際に行を絞るか。空の multi（含む・除外とも 0 件）と両端 null の range は絞らない */
export function isEffectiveFilterValue(value: MasterFilterValue): boolean {
  if (value.kind === 'multi') return value.ids.length > 0 || (value.excludeIds?.length ?? 0) > 0;
  if (value.kind === 'range') return value.min !== null || value.max !== null;
  return true;
}

/** 空の除外リストを持たない形にそろえる（「無い」の表し方を 1 つにする） */
function normalizeValue(value: MasterFilterValue): MasterFilterValue {
  if (value.kind !== 'multi') return value;
  const { ids, excludeIds, match } = value;
  return {
    kind: 'multi',
    ids,
    ...(excludeIds && excludeIds.length > 0 && { excludeIds }),
    ...(match && { match })
  };
}

/**
 * key の値を正規化して更新する。効いていない値（null・空の multi・両端 null の range）は
 * キーごと消す。ただし AND の指定がある multi は、候補を選ぶ前の切り替えを忘れないよう残す。
 * 元オブジェクトは変更しない。
 */
export function setMasterFilterValue(
  values: MasterFilterValues,
  key: string,
  value: MasterFilterValue | null
): MasterFilterValues {
  const shouldClear =
    value === null || (!isEffectiveFilterValue(value) && !(value.kind === 'multi' && value.match));

  if (shouldClear) {
    if (!(key in values)) return values;
    const next: Record<string, MasterFilterValue> = { ...values };
    delete next[key];
    return next;
  }

  return { ...values, [key]: normalizeValue(value) };
}

/**
 * multi の候補 1 件を付け外しする。含むと除外の両方には入れない（反対側にあれば移す）。
 */
export function toggleMultiFilterId(
  values: MasterFilterValues,
  key: string,
  id: string,
  mode: MultiFilterMode
): MasterFilterValues {
  const current = values[key];
  const multi = current?.kind === 'multi' ? current : undefined;
  const included = multi?.ids ?? [];
  const excluded = multi?.excludeIds ?? [];
  const ids = included.filter((existing) => existing !== id);
  const excludeIds = excluded.filter((existing) => existing !== id);
  const wasSelected = (mode === 'include' ? included : excluded).includes(id);
  if (!wasSelected) (mode === 'include' ? ids : excludeIds).push(id);
  return setMasterFilterValue(values, key, {
    kind: 'multi',
    ids,
    excludeIds,
    match: multi?.match
  });
}

/** 適用中チップ 1 件ぶんを外す。multi は含む・除外の片方だけを空にし、ほかはキーごと消す */
export function clearFilterChip(
  values: MasterFilterValues,
  key: string,
  exclude: boolean
): MasterFilterValues {
  const current = values[key];
  if (current?.kind !== 'multi') return setMasterFilterValue(values, key, null);
  return setMasterFilterValue(
    values,
    key,
    exclude ? { ...current, excludeIds: [] } : { ...current, ids: [] }
  );
}

/** 効いている条件の数を返す（含むと除外を両方持つ multi も 1 件） */
export function countActiveFilters(values: MasterFilterValues): number {
  return Object.values(values).filter(isEffectiveFilterValue).length;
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
      const excluded = new Set(value.excludeIds);
      const matchAll = value.match === 'and';
      return (item) => {
        const own = def.valuesOf(item);
        if (own.some((id) => excluded.has(id))) return false;
        if (ids.size === 0) return true;
        return matchAll ? value.ids.every((id) => own.includes(id)) : own.some((id) => ids.has(id));
      };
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

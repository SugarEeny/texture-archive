import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { FilterState } from '../types/ui';
import { todayParts, type YmdParts } from '../utils/contentsFilter/datePresets';
import { resolveDatePresetParams } from '../utils/contentsFilter/resolveDatePresets';

function parseStrings(value: string | null): string[] {
  if (!value) return [];
  return value.split(',').filter(Boolean);
}

function parseIds(value: string | null): number[] {
  if (!value) return [];
  return value.split(',').map(Number).filter(Boolean);
}

function parseFilterFromParams(params: URLSearchParams, today: YmdParts): FilterState {
  const purchase = resolveDatePresetParams(
    params.get('pdpreset'),
    params.get('pdfrom'),
    params.get('pdto'),
    today
  );
  const release = resolveDatePresetParams(
    params.get('rdpreset'),
    params.get('rdfrom'),
    params.get('rdto'),
    today
  );
  return {
    contentTypes: parseStrings(params.get('ct')),
    maturityRatings: parseStrings(params.get('mr')),
    platformTypes: parseStrings(params.get('pt')) as FilterState['platformTypes'],
    platformIds: parseIds(params.get('pid')),
    includeTags: parseIds(params.get('tag')),
    excludeTags: parseIds(params.get('notag')),
    tagMode: (params.get('tagMode') as 'or' | 'and') ?? 'or',
    progress: parseStrings(params.get('progress')) as FilterState['progress'],
    purchaseDateFrom: purchase.from,
    purchaseDateTo: purchase.to,
    purchaseDatePreset: purchase.preset,
    releaseDateFrom: release.from,
    releaseDateTo: release.to,
    releaseDatePreset: release.preset,
    scoreMin: params.get('smin') ? Number(params.get('smin')) : null,
    scoreMax: params.get('smax') ? Number(params.get('smax')) : null,
    scoreUnset: params.get('sunset') === '1',
    priceMin: params.get('pmin') ? Number(params.get('pmin')) : null,
    priceMax: params.get('pmax') ? Number(params.get('pmax')) : null,
    // 0・NaN は「絞り込みなし」に倒す（リスト id は 1 始まり）
    list: Number(params.get('list')) || null
  };
}

/**
 * 日付範囲（pd / rd）の書き込み。印があれば URL には印だけを書き from/to は消す。
 * 印が null、または from/to だけが来たときは印を消す（手入力で範囲を変えたら相対の期間ではなくなる）。
 * 1 回の更新にまとめるため、印と from/to を同じ patch で受ける
 */
function applyDateRange(
  next: URLSearchParams,
  prefix: 'pd' | 'rd',
  v: { from?: string | null; to?: string | null; preset?: FilterState['purchaseDatePreset'] }
): void {
  if (v.preset) {
    next.set(`${prefix}preset`, v.preset);
    next.delete(`${prefix}from`);
    next.delete(`${prefix}to`);
    return;
  }
  if (v.preset === null || v.from !== undefined || v.to !== undefined) {
    next.delete(`${prefix}preset`);
  }
  if (v.from !== undefined) {
    if (v.from) next.set(`${prefix}from`, v.from);
    else next.delete(`${prefix}from`);
  }
  if (v.to !== undefined) {
    if (v.to) next.set(`${prefix}to`, v.to);
    else next.delete(`${prefix}to`);
  }
}

function applyFilterToParams(
  params: URLSearchParams,
  filter: Partial<FilterState>
): URLSearchParams {
  const next = new URLSearchParams(params);

  if (filter.contentTypes !== undefined) {
    if (filter.contentTypes.length) next.set('ct', filter.contentTypes.join(','));
    else next.delete('ct');
  }
  if (filter.maturityRatings !== undefined) {
    if (filter.maturityRatings.length) next.set('mr', filter.maturityRatings.join(','));
    else next.delete('mr');
  }
  if (filter.platformTypes !== undefined) {
    if (filter.platformTypes.length) next.set('pt', filter.platformTypes.join(','));
    else next.delete('pt');
  }
  if (filter.platformIds !== undefined) {
    if (filter.platformIds.length) next.set('pid', filter.platformIds.join(','));
    else next.delete('pid');
  }
  if (filter.includeTags !== undefined) {
    if (filter.includeTags.length) next.set('tag', filter.includeTags.join(','));
    else next.delete('tag');
  }
  if (filter.excludeTags !== undefined) {
    if (filter.excludeTags.length) next.set('notag', filter.excludeTags.join(','));
    else next.delete('notag');
  }
  if (filter.tagMode !== undefined) {
    if (filter.tagMode !== 'or') next.set('tagMode', filter.tagMode);
    else next.delete('tagMode');
  }
  if (filter.progress !== undefined) {
    if (filter.progress.length) next.set('progress', filter.progress.join(','));
    else next.delete('progress');
  }
  applyDateRange(next, 'pd', {
    from: filter.purchaseDateFrom,
    to: filter.purchaseDateTo,
    preset: filter.purchaseDatePreset
  });
  applyDateRange(next, 'rd', {
    from: filter.releaseDateFrom,
    to: filter.releaseDateTo,
    preset: filter.releaseDatePreset
  });
  if (filter.scoreMin !== undefined) {
    if (filter.scoreMin != null) next.set('smin', filter.scoreMin.toString());
    else next.delete('smin');
  }
  if (filter.scoreMax !== undefined) {
    if (filter.scoreMax != null) next.set('smax', filter.scoreMax.toString());
    else next.delete('smax');
  }
  if (filter.scoreUnset !== undefined) {
    if (filter.scoreUnset) next.set('sunset', '1');
    else next.delete('sunset');
  }
  if (filter.priceMin !== undefined) {
    if (filter.priceMin != null) next.set('pmin', filter.priceMin.toString());
    else next.delete('pmin');
  }
  if (filter.priceMax !== undefined) {
    if (filter.priceMax != null) next.set('pmax', filter.priceMax.toString());
    else next.delete('pmax');
  }
  if (filter.list !== undefined) {
    if (filter.list != null) next.set('list', filter.list.toString());
    else next.delete('list');
  }

  return next;
}

/**
 * フィルタが使う URL クエリキー。並び替え（sort）と一括で消したい場面があるため公開する
 * （setSearchParams の関数更新は同一タックでは合成されず後勝ちになるので、
 * clearFilter と clearSort を続けて呼ぶのではなく1回の更新にまとめる必要がある）
 */
export const FILTER_PARAM_KEYS = [
  'ct',
  'mr',
  'pt',
  'pid',
  'tag',
  'notag',
  'tagMode',
  'progress',
  'pdfrom',
  'pdto',
  'pdpreset',
  'rdfrom',
  'rdto',
  'rdpreset',
  'smin',
  'smax',
  'sunset',
  'pmin',
  'pmax',
  // マイリスト。ここに入れることで customViewQuery の VIEW_QUERY_KEYS にも自動で乗り、
  // 「マイリスト かつ タグX」のような組み合わせをカスタムビューとして保存できる
  'list'
] as const;

function countActiveFilterCategories(filter: FilterState): number {
  let count = 0;
  if (filter.contentTypes.length) count++;
  if (filter.maturityRatings.length) count++;
  if (filter.platformTypes.length || filter.platformIds.length) count++;
  if (filter.includeTags.length || filter.excludeTags.length) count++;
  if (filter.progress.length) count++;
  if (filter.purchaseDateFrom || filter.purchaseDateTo) count++;
  if (filter.releaseDateFrom || filter.releaseDateTo) count++;
  if (filter.scoreMin != null || filter.scoreMax != null || filter.scoreUnset) count++;
  if (filter.priceMin != null || filter.priceMax != null) count++;
  if (filter.list != null) count++;
  return count;
}

export function useFilterState() {
  const [searchParams, setSearchParams] = useSearchParams();

  // 相対の期間を日付へ直す基準日。レンダー中に new Date() を読まないため初期値で 1 回だけ取る
  const [today] = useState(() => todayParts(new Date()));

  const filterState = useMemo(
    () => parseFilterFromParams(searchParams, today),
    [searchParams, today]
  );

  const activeFilterCount = useMemo(() => countActiveFilterCategories(filterState), [filterState]);

  const setFilter = useCallback(
    (partial: Partial<FilterState>) => {
      setSearchParams((prev) => applyFilterToParams(prev, partial), { replace: true });
    },
    [setSearchParams]
  );

  const clearFilter = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        FILTER_PARAM_KEYS.forEach((k) => next.delete(k));
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  return { filterState, activeFilterCount, setFilter, clearFilter };
}

export type { FilterState };

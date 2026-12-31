import type { RedirectLabel } from '../../hooks/useFilterRedirects';
import type { FilterState } from '../../types/contentsFilter';
import { NEUTRAL_RELEASE_DATE_LABEL } from '../releaseDateLabel';
import { formatTagName, sharedTagNames } from '../tagUtils';
import { DATE_PRESETS, type DatePreset } from './datePresets';
import { PROGRESS_LABEL, PROGRESS_OPTIONS } from './progressLabels';
import { formatScoreRange } from './scoreRange';

export interface AppliedFilterChip {
  /** React key 用（一意） */
  key: string;
  label: string;
  tone: 'default' | 'exclude' | 'missing';
  /** ✕ ボタンの aria-label */
  removeLabel: string;
  /** setFilter に 1 回渡すと、このチップの条件が外れる */
  patch: Partial<FilterState>;
}

export interface ChipTag {
  id: number;
  name: string;
  primaryParentTitle?: string | null;
}
export interface ChipNamed {
  id: string | number;
  name: string;
}
export interface ChipList {
  id: number;
  name: string;
  isOwner: boolean;
  ownerName: string;
}

export interface MissingFilterIds {
  includeTags: number[];
  excludeTags: number[];
  platforms: number[];
  list: number | null;
}

/** マスタ未取得（tags 空 / platforms 空 / listsLoaded=false）の種類は欠番扱いしない */
export function findMissingFilterIds(args: {
  filterState: Pick<FilterState, 'includeTags' | 'excludeTags' | 'platformIds' | 'list'>;
  tags: readonly Pick<ChipTag, 'id'>[];
  platforms: readonly Pick<ChipNamed, 'id'>[];
  lists: readonly Pick<ChipList, 'id'>[];
  listsLoaded: boolean;
}): MissingFilterIds {
  const { filterState: f, tags, platforms, lists, listsLoaded } = args;
  const knownTags = new Set(tags.map((t) => t.id));
  const knownPlatforms = new Set(platforms.map((p) => Number(p.id)));
  return {
    includeTags: tags.length ? f.includeTags.filter((id) => !knownTags.has(id)) : [],
    excludeTags: tags.length ? f.excludeTags.filter((id) => !knownTags.has(id)) : [],
    platforms: platforms.length ? f.platformIds.filter((id) => !knownPlatforms.has(id)) : [],
    list: listsLoaded && f.list != null && !lists.some((l) => l.id === f.list) ? f.list : null
  };
}

export interface AppliedFilterChipsInput {
  filterState: FilterState;
  tags: readonly ChipTag[];
  platforms: readonly ChipNamed[];
  contentTypes: readonly ChipNamed[];
  maturityRatings: readonly ChipNamed[];
  lists: readonly ChipList[];
  listsLoaded: boolean;
  redirects: {
    tags: ReadonlyMap<number, RedirectLabel>;
    platforms: ReadonlyMap<number, RedirectLabel>;
  };
  isAdmin: boolean;
}

function normalChip(
  key: string,
  label: string,
  patch: Partial<FilterState>,
  tone: AppliedFilterChip['tone'] = 'default'
): AppliedFilterChip {
  return { key, label, tone, removeLabel: `「${label}」を外す`, patch };
}

function missingChip(
  key: string,
  kind: string,
  id: number,
  patch: Partial<FilterState>,
  redirect?: RedirectLabel
): AppliedFilterChip {
  return {
    key,
    tone: 'missing',
    label: redirect ? `統合済み: ${redirect.from} → ${redirect.to}` : `削除済み(#${id})`,
    removeLabel: redirect
      ? `統合済みの${kind}「${redirect.from}」を外す`
      : `削除済みの${kind} #${id} を外す`,
    patch
  };
}

function without<T>(arr: readonly T[], v: T): T[] {
  return arr.filter((x) => x !== v);
}

function rangeText(from: string | null, to: string | null): string {
  if (from && to) return `${from}〜${to}`;
  return from ? `${from}〜` : `〜${to}`;
}

function listChips(i: AppliedFilterChipsInput, missing: MissingFilterIds): AppliedFilterChip[] {
  const id = i.filterState.list;
  if (id == null) return [];
  const patch = { list: null };
  if (missing.list != null) return [missingChip(`list-missing-${id}`, 'リスト', id, patch)];
  const list = i.lists.find((l) => l.id === id);
  if (!list) return [];
  const name = list.isOwner ? list.name : `${list.name}（${list.ownerName}）`;
  return [normalChip(`list-${id}`, `マイリスト ${name}`, patch)];
}

function platformChips(i: AppliedFilterChipsInput, missing: MissingFilterIds) {
  const f = i.filterState;
  const types = f.platformTypes.flatMap((t) => {
    const name = t === 'purchase' ? '購入' : t === 'subscription' ? 'サブスク' : null;
    if (!name) return [];
    return [
      normalChip(`ptype-${t}`, `種別 ${name}`, { platformTypes: without(f.platformTypes, t) })
    ];
  });
  const ids = f.platformIds.flatMap((id) => {
    const patch = { platformIds: without(f.platformIds, id) };
    if (missing.platforms.includes(id)) {
      return [
        missingChip(
          `pid-missing-${id}`,
          'プラットフォーム',
          id,
          patch,
          i.redirects.platforms.get(id)
        )
      ];
    }
    const p = i.platforms.find((x) => Number(x.id) === id);
    return p ? [normalChip(`pid-${id}`, p.name, patch)] : [];
  });
  return [...types, ...ids];
}

function masterChips(
  prefix: string,
  key: 'contentTypes' | 'maturityRatings',
  master: readonly ChipNamed[],
  f: FilterState
): AppliedFilterChip[] {
  return f[key].flatMap((id) => {
    const m = master.find((x) => String(x.id) === id);
    return m ? [normalChip(`${prefix}-${id}`, m.name, { [key]: without(f[key], id) })] : [];
  });
}

function tagChips(
  i: AppliedFilterChipsInput,
  missing: MissingFilterIds,
  exclude: boolean
): AppliedFilterChip[] {
  const f = i.filterState;
  const field = exclude ? 'excludeTags' : 'includeTags';
  const kind = exclude ? '除外タグ' : 'タグ';
  const prefix = exclude ? 'xtag' : 'tag';
  return f[field].flatMap((id) => {
    const patch = { [field]: without(f[field], id) };
    if (missing[field].includes(id)) {
      return [missingChip(`${prefix}-missing-${id}`, kind, id, patch, i.redirects.tags.get(id))];
    }
    const t = i.tags.find((x) => x.id === id);
    if (!t) return [];
    const label = `${exclude ? '除外' : 'タグ'} ${formatTagName(t, sharedTagNames(i.tags))}`;
    return [normalChip(`${prefix}-${id}`, label, patch, exclude ? 'exclude' : 'default')];
  });
}

function scoreChips(f: FilterState): AppliedFilterChip[] {
  const out: AppliedFilterChip[] = [];
  const text = formatScoreRange({ min: f.scoreMin, max: f.scoreMax });
  if (text) out.push(normalChip('score', `スコア ${text}`, { scoreMin: null, scoreMax: null }));
  if (f.scoreUnset) out.push(normalChip('score-unset', 'スコア 未設定', { scoreUnset: false }));
  return out;
}

function progressChips(f: FilterState): AppliedFilterChip[] {
  return f.progress.flatMap((v) => {
    const o = PROGRESS_OPTIONS.find((x) => x.value === v);
    return o
      ? [
          normalChip(`progress-${v}`, `${PROGRESS_LABEL} ${o.label}`, {
            progress: without(f.progress, v)
          })
        ]
      : [];
  });
}

function presetLabel(preset: DatePreset): string {
  return DATE_PRESETS.find((p) => p.value === preset)?.label ?? preset;
}

function rangeChips(f: FilterState, isAdmin: boolean): AppliedFilterChip[] {
  const out: AppliedFilterChip[] = [];
  if (f.releaseDateFrom || f.releaseDateTo) {
    const preset = f.releaseDatePreset;
    const label = `${NEUTRAL_RELEASE_DATE_LABEL} ${
      preset ? presetLabel(preset) : rangeText(f.releaseDateFrom, f.releaseDateTo)
    }`;
    const patch: Partial<FilterState> = { releaseDateFrom: null, releaseDateTo: null };
    if (preset) patch.releaseDatePreset = null;
    out.push(normalChip('release', label, patch));
  }
  if (f.purchaseDateFrom || f.purchaseDateTo) {
    const preset = f.purchaseDatePreset;
    const label = `購入日 ${preset ? presetLabel(preset) : rangeText(f.purchaseDateFrom, f.purchaseDateTo)}`;
    const patch: Partial<FilterState> = { purchaseDateFrom: null, purchaseDateTo: null };
    if (preset) patch.purchaseDatePreset = null;
    out.push(normalChip('purchase', label, patch));
  }
  if (isAdmin && (f.priceMin != null || f.priceMax != null)) {
    const yen = (n: number | null) => (n == null ? '' : `¥${n.toLocaleString('ja-JP')}`);
    const label = `価格 ${yen(f.priceMin)}〜${yen(f.priceMax)}`;
    out.push(normalChip('price', label, { priceMin: null, priceMax: null }));
  }
  return out;
}

/** 適用中の絞り込みをチップへ。tagMode はチップにしない */
export function buildAppliedFilterChips(i: AppliedFilterChipsInput): AppliedFilterChip[] {
  const missing = findMissingFilterIds({
    filterState: i.filterState,
    tags: i.tags,
    platforms: i.platforms,
    lists: i.lists,
    listsLoaded: i.listsLoaded
  });
  return [
    ...listChips(i, missing),
    ...platformChips(i, missing),
    ...masterChips('ct', 'contentTypes', i.contentTypes, i.filterState),
    ...masterChips('mr', 'maturityRatings', i.maturityRatings, i.filterState),
    ...tagChips(i, missing, false),
    ...tagChips(i, missing, true),
    ...scoreChips(i.filterState),
    ...progressChips(i.filterState),
    ...rangeChips(i.filterState, i.isAdmin)
  ];
}

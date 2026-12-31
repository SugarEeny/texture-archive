import { useMemo, useState } from 'react';
import { CandidateBox, type CandidateTab } from '@/components/common/CandidateBox';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { OptionView } from '@/utils/masterFilter/masterFilterLabels';
import type { FilterOption, MultiFilterMode } from '@/utils/masterFilter/types';
import { includesMatch } from '@/utils/kanaMatch';
import { FilterSegment, type FilterSegmentOption } from './FilterSegment';

// 文言は作品一覧のタグ欄（FilterTagSection / AttributesGroup）とそろえる
const MODE_OPTIONS: readonly FilterSegmentOption[] = [
  { value: 'include', label: '含む' },
  { value: 'exclude', label: '除外', tone: 'destructive' }
];
const MATCH_OPTIONS: readonly FilterSegmentOption[] = [
  { value: 'or', label: 'OR' },
  { value: 'and', label: 'AND' }
];

/** 既定値の参照を保ち、除外を使わない画面で useMemo を毎回無効にしない */
const NO_IDS: readonly string[] = [];
const NO_GROUPS: readonly FilterOption[] = [];

interface FilterMultiPillsProps {
  label: string;
  options: readonly OptionView[];
  /** 含む側に選んでいる候補 */
  selectedIds: readonly string[];
  /** 除外側に選んでいる候補 */
  excludedIds?: readonly string[];
  onToggle: (id: string, mode: MultiFilterMode) => void;
  /** 含む側をすべて満たす行だけにするか。onMatchAllChange を渡したときだけ切り替えを出す */
  matchAll?: boolean;
  onMatchAllChange?: (matchAll: boolean) => void;
  /** true なら上に検索欄を出し、候補を箱に入れてスクロールさせる（検索語はこの部品内の state） */
  searchable?: boolean;
  /** 候補の分類。2 つ以上あれば箱の上にタブを出す（searchable のときだけ） */
  groups?: readonly FilterOption[];
}

/** 複数選択のピル群。「含む / 除外」を切り替えてから候補を押すと、その側へ足す */
export function FilterMultiPills({
  label,
  options,
  selectedIds,
  excludedIds = NO_IDS,
  onToggle,
  matchAll = false,
  onMatchAllChange,
  searchable,
  groups = NO_GROUPS
}: FilterMultiPillsProps) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<MultiFilterMode>('include');
  const [groupId, setGroupId] = useState<string | undefined>(undefined);
  // 選んでいた分類の候補が無くなったら「全て」に戻す
  const activeGroupId = groups.some((g) => g.id === groupId) ? groupId : undefined;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const excludedSet = useMemo(() => new Set(excludedIds), [excludedIds]);
  // 選択中の候補は検索語に当たらなくても表に残す（外れたことに気付かないまま絞り込まれるのを防ぐ）
  const visible = useMemo(() => {
    const normalized = query.trim();
    const inGroup =
      activeGroupId === undefined ? options : options.filter((o) => o.groupId === activeGroupId);
    if (!normalized) return inGroup;
    return inGroup.filter(
      (option) =>
        selectedSet.has(option.id) ||
        excludedSet.has(option.id) ||
        includesMatch(option.label, normalized)
    );
  }, [options, query, activeGroupId, selectedSet, excludedSet]);

  const tabs: CandidateTab<string | undefined>[] =
    groups.length > 1
      ? [{ id: undefined, name: '全て' }, ...groups.map((g) => ({ id: g.id, name: g.label }))]
      : [];
  const pills = visible.map((option) => (
    <FilterPill
      key={option.id}
      option={option}
      state={selectedSet.has(option.id) ? 'include' : excludedSet.has(option.id) ? 'exclude' : null}
      onToggle={(id) => onToggle(id, mode)}
      small={searchable}
    />
  ));

  const modeSegment = (
    <FilterSegment
      label={`${label}の追加先`}
      size='sm'
      options={MODE_OPTIONS}
      value={mode}
      onChange={(value) => setMode(value === 'exclude' ? 'exclude' : 'include')}
    />
  );

  return (
    <div>
      <div className='mb-2.5 flex min-h-7 flex-wrap items-center gap-2'>
        <p className='text-xs font-semibold uppercase tracking-wide text-muted-foreground'>
          {label}
        </p>
        {/* 入りきらないときは 2 つまとめて次の行の右端へ送る */}
        <div className='ml-auto flex gap-2'>
          {onMatchAllChange && (
            <FilterSegment
              label={`${label}の一致条件`}
              size='sm'
              options={MATCH_OPTIONS}
              value={matchAll ? 'and' : 'or'}
              onChange={(value) => onMatchAllChange(value === 'and')}
            />
          )}
          {!searchable && modeSegment}
        </div>
      </div>
      {searchable && (
        <div className='mb-2 flex items-center gap-2'>
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='絞り込み'
            aria-label={`${label}を絞り込み`}
            className='h-8 min-w-0 flex-1 text-sm'
          />
          {modeSegment}
        </div>
      )}
      {searchable ? (
        <CandidateBox
          tabs={tabs}
          selectedTabId={activeGroupId}
          onTabChange={setGroupId}
          emptyText={
            visible.length > 0 ? null : query.trim() ? '見つかりません' : '候補がありません'
          }
        >
          {pills}
        </CandidateBox>
      ) : (
        <div className='flex flex-wrap gap-2'>{pills}</div>
      )}
    </div>
  );
}

function pillName(option: OptionView, state: MultiFilterMode | null): string {
  const notes = [option.missing && '削除済み', state === 'exclude' && '除外'].filter(Boolean);
  return notes.length > 0 ? `${option.label}（${notes.join('・')}）` : option.label;
}

function FilterPill({
  option,
  state,
  onToggle,
  small
}: {
  option: OptionView;
  /** どちら側に選ばれているか。null は未選択 */
  state: MultiFilterMode | null;
  onToggle: (id: string) => void;
  /** 箱の中に並べる大きさ（作品一覧のタグ欄と同じ） */
  small?: boolean;
}) {
  return (
    <button
      type='button'
      aria-pressed={state !== null}
      aria-label={pillName(option, state)}
      onClick={() => onToggle(option.id)}
      className={cn(
        'rounded-full transition-colors',
        small ? 'px-2 py-0.5 text-xs' : 'h-8 border px-3.5 text-sm',
        option.missing
          ? 'border-border bg-muted text-muted-foreground line-through hover:bg-accent'
          : state === 'include'
            ? 'border-transparent bg-primary-soft font-semibold text-primary'
            : state === 'exclude'
              ? 'border-transparent bg-destructive/10 font-semibold text-destructive'
              : small
                ? 'bg-muted hover:bg-primary/10 hover:text-primary'
                : 'border-border text-foreground hover:bg-accent'
      )}
    >
      {/* 色だけに頼らず見分けられるようにする記号（作品一覧のタグ欄と同じ） */}
      {state && <span aria-hidden='true'>{state === 'include' ? '+' : '−'}</span>}
      {option.label}
    </button>
  );
}

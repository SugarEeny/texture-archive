import { useState, useMemo, useEffect } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import { Check, Filter, X } from 'lucide-react';
import { UnifiedModal } from '@/components/UnifiedModal';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { TagCategoryWithCount } from '@/services/api';
import { FilterSegment } from './filter/FilterSegment';
import type { AdultFilter, SelectedCategory } from '@/pages/MasterTagsPage/useTagsState';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: TagCategoryWithCount[];
  selectedCategory: SelectedCategory;
  onSelect: (category: SelectedCategory) => void;
  adultFilter: AdultFilter;
  onAdultChange: (value: AdultFilter) => void;
}

interface FilterRowProps {
  label: string;
  selected: boolean;
  count?: number;
  onClick: () => void;
}

const ADULT_OPTIONS = [
  { value: null, label: 'すべて' },
  { value: 'yes', label: 'あり' },
  { value: 'no', label: 'なし' }
] as const;

function FilterRow({ label, selected, count, onClick }: FilterRowProps) {
  return (
    <li role='listitem'>
      <button
        type='button'
        onClick={onClick}
        className={cn(
          'w-full flex items-center justify-between px-3 py-2.5 text-sm rounded-lg transition-colors text-left',
          'hover:bg-accent',
          selected && 'bg-primary/5 font-medium'
        )}
      >
        <span>{label}</span>
        <span className='flex items-center gap-1.5 shrink-0'>
          {count != null && (
            <span className='text-xs text-muted-foreground tabular-nums'>{count}</span>
          )}
          {selected && <Check size={14} className='text-primary' />}
        </span>
      </button>
    </li>
  );
}

export function TagFilterModal({
  open,
  onOpenChange,
  categories,
  selectedCategory,
  onSelect,
  adultFilter,
  onAdultChange
}: Props) {
  const [query, setQuery] = useState('');

  // モーダルが開くたびに検索をリセット
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- モーダル open 時の検索リセット
    if (open) setQuery('');
  }, [open]);

  const filteredCategories = useMemo(() => {
    const sorted = [...categories].sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    if (!query) return sorted;
    const q = query;
    return sorted.filter((c) => includesMatch(c.name, q));
  }, [categories, query]);

  function handleSelect(value: SelectedCategory) {
    onSelect(value);
    onOpenChange(false);
  }

  return (
    <UnifiedModal closeOnBrowserBack open={open} onOpenChange={onOpenChange} className='w-80'>
      <div className='p-4'>
        <h2 className='text-base font-semibold mb-3'>絞り込む</h2>

        {/* 成人向け（選んでも閉じない。カテゴリーと AND で効く） */}
        <div className='mb-3'>
          <p className='mb-1 text-xs text-muted-foreground'>成人向け</p>
          <FilterSegment
            fill
            label='成人向け'
            options={ADULT_OPTIONS}
            value={adultFilter}
            onChange={(v) => onAdultChange(v as AdultFilter)}
          />
        </div>

        {/* 検索入力 */}
        <div className='relative flex items-center mb-3'>
          <Filter size={13} className='absolute left-3 text-muted-foreground pointer-events-none' />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='カテゴリーを検索'
            aria-label='カテゴリーを検索'
            className='pl-8 pr-7 h-8 text-sm bg-card border-border'
          />
          {query && (
            <button
              type='button'
              onClick={() => setQuery('')}
              aria-label='検索をクリア'
              className='absolute right-2 text-muted-foreground hover:text-foreground transition-colors'
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* ピン留め: 検索対象外で常時表示 */}
        <ul className='space-y-0.5'>
          <FilterRow
            label='すべて'
            selected={selectedCategory === undefined}
            onClick={() => handleSelect(undefined)}
          />
          <FilterRow
            label='未分類'
            selected={selectedCategory === null}
            onClick={() => handleSelect(null)}
          />
        </ul>

        <div className='border-t border-border my-2' />

        {/* スクロール可能なカテゴリー一覧 */}
        <ul className='space-y-0.5 max-h-64 overflow-y-auto'>
          {filteredCategories.length === 0 ? (
            <li className='px-3 py-4 text-sm text-muted-foreground text-center'>
              該当するカテゴリーがありません
            </li>
          ) : (
            filteredCategories.map((c) => (
              <FilterRow
                key={c.id}
                label={c.name}
                count={c.tagCount}
                selected={selectedCategory === c.id}
                onClick={() => handleSelect(c.id)}
              />
            ))
          )}
        </ul>
      </div>
    </UnifiedModal>
  );
}

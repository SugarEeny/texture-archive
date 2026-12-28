import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { OptionView } from '@/utils/masterFilter/masterFilterLabels';
import { includesMatch } from '@/utils/kanaMatch';

interface FilterMultiPillsProps {
  label: string;
  options: readonly OptionView[];
  selectedIds: readonly string[];
  onToggle: (id: string) => void;
  /** true なら上に検索欄を出す（候補の絞り込みはこの部品内の state。大小を畳んで一致） */
  searchable?: boolean;
}

/** 複数選択のピル群。役割・プラットフォーム等、候補が多いマスタ絞り込みで使う */
export function FilterMultiPills({
  label,
  options,
  selectedIds,
  onToggle,
  searchable
}: FilterMultiPillsProps) {
  const [query, setQuery] = useState('');
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  // 選択中の候補は検索語に当たらなくても表に残す（外れたことに気付かないまま絞り込まれるのを防ぐ）
  const visible = useMemo(() => {
    const normalized = query.trim();
    if (!normalized) return options;
    return options.filter(
      (option) => selectedSet.has(option.id) || includesMatch(option.label, normalized)
    );
  }, [options, query, selectedSet]);

  return (
    <div>
      <p className='mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground'>
        {label}
      </p>
      {searchable && (
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='絞り込み'
          aria-label={`${label}を絞り込み`}
          className='mb-2 h-8 text-sm'
        />
      )}
      <div className='flex flex-wrap gap-2'>
        {visible.map((option) => (
          <FilterPill
            key={option.id}
            option={option}
            selected={selectedSet.has(option.id)}
            onToggle={onToggle}
          />
        ))}
      </div>
    </div>
  );
}

function FilterPill({
  option,
  selected,
  onToggle
}: {
  option: OptionView;
  selected: boolean;
  onToggle: (id: string) => void;
}) {
  const accessibleName = option.missing ? `${option.label}（削除済み）` : option.label;
  return (
    <button
      type='button'
      aria-pressed={selected}
      aria-label={accessibleName}
      onClick={() => onToggle(option.id)}
      className={cn(
        'h-8 rounded-full border px-3.5 text-sm transition-colors',
        option.missing
          ? 'border-border bg-muted text-muted-foreground line-through hover:bg-accent'
          : selected
            ? 'border-transparent bg-primary-soft font-semibold text-primary'
            : 'border-border text-foreground hover:bg-accent'
      )}
    >
      {option.label}
    </button>
  );
}

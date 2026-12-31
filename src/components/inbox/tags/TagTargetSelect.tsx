import { useMemo, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { TagSuggestion } from '../../../services/api';
import { useTagLabel } from '../../../hooks/useTagLabel';
import { includesMatch } from '../../../utils/kanaMatch';
import { sortTagsByOrder } from '../../../utils/tagOrder';
import { useTagOrder } from '../../../utils/tagOrderSettingStore';
import { cn } from '../../../lib/utils';

interface TagRef {
  id: number;
  name: string;
}
type TagOption = Pick<
  TagSuggestion,
  'id' | 'name' | 'aliases' | 'usageCount' | 'primaryParentTitle'
>;

interface Props {
  label: string;
  /** 選ばなくても先へ進める欄（選ぶまで警告の色で示さない） */
  optional?: boolean;
  selected: TagRef | null;
  options: readonly TagOption[];
  onSelect: (tag: TagOption) => void;
}

/** 検索結果の表示上限（全件を描かない） */
const LIMIT = 50;

/**
 * 登録済みのタグを 1 つ選ぶ（別名のまとめ先・親タグの追加）。開くと、設定の「タグの並び順」で並び、名前・別名で（かなを区別せずに）絞れる。
 * `PublisherSelect` と同じ見た目・操作。
 */
export function TagTargetSelect({ label, optional = false, selected, options, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const tagLabel = useTagLabel();

  const order = useTagOrder();
  // 行の数だけ置かれることがあるので、並べるのは開いてから
  const results = useMemo(() => {
    if (!open) return [];
    const q = query.trim();
    const matched = options.filter(
      ({ name, aliases }) => q === '' || [name, ...aliases].some((t) => includesMatch(t, q))
    );
    return sortTagsByOrder(matched, order).slice(0, LIMIT);
  }, [open, options, query, order]);

  const pick = (tag: TagOption) => {
    onSelect(tag);
    setOpen(false);
    setQuery('');
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type='button'
          role='combobox'
          aria-label={label}
          aria-expanded={open}
          className={cn(
            'flex h-9 w-full min-w-0 items-center gap-2 rounded-lg border bg-background px-3 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 max-lg:h-10',
            selected || optional ? 'border-border-strong' : 'border-warning'
          )}
        >
          <Search className='size-4 shrink-0 text-muted-foreground' aria-hidden />
          <span className={cn('min-w-0 flex-1 truncate', !selected && 'text-muted-foreground')}>
            {selected?.name ?? 'タグを名前で探す'}
          </span>
          <ChevronDown className='size-4 shrink-0 text-muted-foreground' aria-hidden />
        </button>
      </PopoverTrigger>
      {/* z-[80]: SP の一括の窓（UnifiedModal のカード z-70）より前面に出す */}
      <PopoverContent
        align='start'
        className='z-[80] w-(--radix-popover-trigger-width) min-w-60 rounded-xl p-1'
      >
        <input
          type='text'
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='タグを検索…'
          aria-label='タグを検索'
          className='h-9 w-full border-b border-border bg-transparent px-2 text-sm outline-none'
        />
        <div role='listbox' aria-label='タグ' className='mt-1 max-h-60 overflow-y-auto'>
          {results.map((tag) => {
            const isSelected = tag.id === selected?.id;
            return (
              <button
                key={tag.id}
                type='button'
                role='option'
                aria-selected={isSelected}
                onClick={() => pick(tag)}
                className={cn(
                  'flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent',
                  isSelected && 'text-primary'
                )}
              >
                <span className='min-w-0 flex-1 truncate'>{tagLabel(tag)}</span>
                {isSelected && <Check className='size-4 shrink-0' aria-hidden />}
              </button>
            );
          })}
          {results.length === 0 && (
            <p className='px-2 py-2 text-xs text-muted-foreground'>見つかりません</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

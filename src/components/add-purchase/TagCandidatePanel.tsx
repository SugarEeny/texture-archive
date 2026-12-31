import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { TagSuggestion } from '../../services/api';
import type { TagCategoryItem } from '../common/TagCategoryBrowser';
import { useTagLabel } from '../../hooks/useTagLabel';

interface Props {
  categories: TagCategoryItem[];
  suggestions: TagSuggestion[];
  selectedCategoryId: number | null | undefined;
  onCategoryChange: (id: number | null | undefined) => void;
  onTagClick: (tag: TagSuggestion) => void;
  filterText: string;
  onFilterChange: (v: string) => void;
  onFilterKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  emptyText?: string;
  tagPrefix?: string;
  className?: string;
  /** 「新規」バッジを付ける候補の判定（メタデータ取り込みで未登録の語を見分けるため） */
  markNew?: (tag: TagSuggestion) => boolean;
}

export function TagCandidatePanel({
  categories,
  suggestions,
  selectedCategoryId,
  onCategoryChange,
  onTagClick,
  filterText,
  onFilterChange,
  onFilterKeyDown,
  emptyText = 'タグが存在しません',
  tagPrefix = '+ ',
  className,
  markNew
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const tagLabel = useTagLabel();

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      el.scrollLeft += e.deltaX !== 0 ? e.deltaX : e.deltaY;
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const selected = el.querySelector<HTMLElement>('[data-selected="true"]');
    if (!selected) return;
    const elLeft = selected.offsetLeft;
    const elRight = selected.offsetLeft + selected.offsetWidth;
    if (elLeft < el.scrollLeft) {
      el.scrollLeft = elLeft;
    } else if (elRight > el.scrollLeft + el.clientWidth) {
      el.scrollLeft = elRight - el.clientWidth;
    }
  }, [selectedCategoryId]);

  function moveCategory(direction: -1 | 1) {
    const idx = categories.findIndex((cat) => cat.id === selectedCategoryId);
    const next = Math.max(0, Math.min(categories.length - 1, idx + direction));
    onCategoryChange(categories[next].id);
  }

  return (
    <div
      className={cn('flex flex-col h-64 bg-background rounded-xl border border-border', className)}
    >
      {/* カテゴリタブ */}
      <div className='flex items-center shrink-0 border-b border-border'>
        <button
          type='button'
          className='shrink-0 px-1.5 h-8 text-muted-foreground hover:text-foreground transition-colors'
          onClick={() => moveCategory(-1)}
          aria-label='左にスクロール'
        >
          <ChevronLeft className='w-3.5 h-3.5' />
        </button>
        <div ref={scrollRef} className='flex-1 flex gap-0.5 overflow-x-hidden py-1 relative'>
          {categories.map((cat) => (
            <button
              key={cat.id === undefined ? '__all' : cat.id === null ? '__uncategorized' : cat.id}
              type='button'
              data-selected={String(selectedCategoryId === cat.id)}
              onClick={() => onCategoryChange(cat.id)}
              className={cn(
                'shrink-0 text-xs h-6 px-3 rounded-sm transition-colors',
                selectedCategoryId === cat.id
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent'
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>
        <button
          type='button'
          className='shrink-0 px-1.5 h-8 text-muted-foreground hover:text-foreground transition-colors'
          onClick={() => moveCategory(1)}
          aria-label='右にスクロール'
        >
          <ChevronRight className='w-3.5 h-3.5' />
        </button>
      </div>

      {/* タグ一覧 */}
      <div className='flex-1 overflow-y-auto px-2 py-2'>
        {suggestions.length > 0 ? (
          <div className='flex flex-wrap gap-1.5'>
            {suggestions.map((tag) => (
              <button
                key={tag.id}
                type='button'
                className='text-xs px-2 py-0.5 rounded-full bg-muted hover:bg-primary/10 hover:text-primary transition-colors'
                onClick={() => onTagClick(tag)}
              >
                {tagPrefix}
                {tagLabel(tag)}
                {markNew?.(tag) && (
                  <span className='ml-1 text-[10px] text-muted-foreground'>新規</span>
                )}
              </button>
            ))}
          </div>
        ) : (
          <p className='text-xs text-muted-foreground'>{emptyText}</p>
        )}
      </div>

      {/* フッター：絞り込み入力 */}
      <div className='shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 border-t border-border'>
        <Search className='w-3.5 h-3.5 text-muted-foreground shrink-0' />
        <input
          type='text'
          value={filterText}
          onChange={(e) => onFilterChange(e.target.value)}
          onKeyDown={onFilterKeyDown}
          placeholder='タグ名で絞り込む...'
          className='flex-1 text-xs bg-transparent outline-none placeholder:text-muted-foreground'
        />
      </div>
    </div>
  );
}

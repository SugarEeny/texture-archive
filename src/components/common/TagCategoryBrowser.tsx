import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { TagSuggestion } from '../../services/api';
import { formatTagName } from '../../utils/tagUtils';

export interface TagCategoryItem {
  id: number | null | undefined;
  name: string;
}

type TagVariant = 'include' | 'exclude' | 'default';

interface TagCategoryBrowserProps {
  categories: TagCategoryItem[];
  suggestions: TagSuggestion[];
  selectedCategoryId: number | null | undefined;
  onCategoryChange: (id: number | null | undefined) => void;
  onTagClick: (tag: TagSuggestion) => void;
  getTagVariant?: (tag: TagSuggestion) => TagVariant;
  disabledTagIds?: number[];
  emptyText?: string;
  tagPrefix?: string;
  /** true のとき include に「+」・exclude に「−」を付ける（色だけに頼らない区別。既定 false） */
  showVariantMarks?: boolean;
}

export function TagCategoryBrowser({
  categories,
  suggestions,
  selectedCategoryId,
  onCategoryChange,
  onTagClick,
  getTagVariant,
  disabledTagIds,
  emptyText = 'タグが存在しません',
  tagPrefix = '',
  showVariantMarks = false
}: TagCategoryBrowserProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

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
    <div className='border border-border rounded-xl overflow-hidden'>
      <div className='flex items-center border-b border-border'>
        <button
          type='button'
          className='shrink-0 px-1.5 h-8 text-muted-foreground hover:text-foreground transition-colors'
          onClick={() => moveCategory(-1)}
          aria-label='左にスクロール'
        >
          <ChevronLeft className='w-4 h-4' />
        </button>
        <div
          ref={scrollRef}
          className='flex-1 flex gap-0.5 overflow-x-auto no-scrollbar py-1 relative'
        >
          {categories.map((cat) => (
            <button
              key={cat.id === undefined ? '__all' : cat.id === null ? '__uncategorized' : cat.id}
              type='button'
              data-selected={String(selectedCategoryId === cat.id)}
              onClick={() => onCategoryChange(cat.id)}
              className={cn(
                // タブバーなので、アクティブは §6.3-3 の「選択中」= bg-primary-soft + text-primary。
                // 未選択のホバーは「押すと選ばれる」予告なので §6.1 の primary 系（下段のタグと同じ作法）
                'shrink-0 text-xs h-6 px-3 rounded-sm transition-colors',
                selectedCategoryId === cat.id
                  ? 'bg-primary-soft text-primary'
                  : 'text-muted-foreground hover:bg-primary/10 hover:text-primary'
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
          <ChevronRight className='w-4 h-4' />
        </button>
      </div>
      <div className='border-t border-border px-3 py-2 h-48 overflow-y-auto'>
        {suggestions.length > 0 ? (
          <div className='flex flex-wrap gap-1.5'>
            {suggestions.map((tag) => {
              const variant: TagVariant = getTagVariant ? getTagVariant(tag) : 'default';
              const isDisabled = disabledTagIds?.includes(tag.id) ?? false;
              return (
                <button
                  key={tag.id}
                  type='button'
                  disabled={isDisabled}
                  data-variant={variant}
                  className={cn(
                    'text-xs px-2 py-0.5 rounded-full transition-colors',
                    isDisabled && 'opacity-50 cursor-not-allowed',
                    !isDisabled &&
                      variant === 'include' &&
                      'bg-primary/10 text-primary hover:bg-primary/20',
                    !isDisabled &&
                      variant === 'exclude' &&
                      'bg-destructive/10 text-destructive hover:bg-destructive/20',
                    !isDisabled &&
                      variant === 'default' &&
                      'bg-muted hover:bg-primary/10 hover:text-primary'
                  )}
                  onClick={() => !isDisabled && onTagClick(tag)}
                >
                  {showVariantMarks && variant !== 'default' && (
                    <span aria-hidden='true'>{variant === 'include' ? '+' : '−'}</span>
                  )}
                  {tagPrefix}
                  {formatTagName(tag.name, tag.primaryParentTitle)}
                </button>
              );
            })}
          </div>
        ) : (
          <p className='text-xs text-muted-foreground'>{emptyText}</p>
        )}
      </div>
    </div>
  );
}

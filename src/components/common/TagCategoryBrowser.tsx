import { cn } from '@/lib/utils';
import type { TagSuggestion } from '../../services/api';
import { useTagLabel } from '../../hooks/useTagLabel';
import { CandidateBox } from './CandidateBox';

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
  const tagLabel = useTagLabel();

  return (
    <CandidateBox
      tabs={categories}
      selectedTabId={selectedCategoryId}
      onTabChange={onCategoryChange}
      emptyText={suggestions.length > 0 ? null : emptyText}
    >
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
            {tagLabel(tag)}
          </button>
        );
      })}
    </CandidateBox>
  );
}

import { RotateCcw } from 'lucide-react';
import { useState, useMemo } from 'react';
import { cn } from '@/lib/utils';
import { useTagData } from '../../contexts/useTagData';
import { useOrderedTags } from '../../hooks/useOrderedTags';
import { TagCategoryBrowser } from '../common/TagCategoryBrowser';
import { TagSelectedPanel } from '../add-purchase/TagSelectedPanel';
import type { TagSuggestion } from '../../services/api';
import type { TagEntry } from '../../hooks/useTagForm';

interface Props {
  tags: TagEntry[];
  onAdd: (tag: TagSuggestion) => void;
  onRemove: (index: number) => void;
  isModified?: boolean;
  onReset?: () => void;
}

export function PageMetaTagPicker({ tags, onAdd, onRemove, isModified, onReset }: Props) {
  const { allTags, tagCategories } = useTagData();
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null | undefined>(
    undefined
  );

  const selectedIds = new Set(tags.map((t) => t.id).filter(Boolean) as number[]);

  const orderedTags = useOrderedTags(allTags);
  const suggestions = useMemo(() => {
    const selectedNames = new Set(tags.map((t) => t.name));
    return orderedTags
      .filter((t) => !selectedNames.has(t.name))
      .filter((t) =>
        selectedCategoryId === undefined
          ? true
          : selectedCategoryId === null
            ? t.categoryId === null
            : t.categoryId === selectedCategoryId
      );
  }, [orderedTags, tags, selectedCategoryId]);

  const categories = [
    { id: undefined as number | null | undefined, name: '全て' },
    { id: null, name: '未分類' },
    ...tagCategories.map((c) => ({ id: c.id as number | null | undefined, name: c.name }))
  ];

  return (
    <div className='flex flex-col gap-2 px-4 pb-3'>
      <div className='flex items-center gap-1.5 pt-2 shrink-0'>
        <span
          className={cn(
            'text-xs font-semibold uppercase tracking-wide',
            isModified ? 'text-warning' : 'text-muted-foreground'
          )}
        >
          タグ
        </span>
        {isModified && onReset && (
          <button
            type='button'
            aria-label='タグをリセット'
            onClick={onReset}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      <div className='shrink-0'>
        <TagCategoryBrowser
          categories={categories}
          suggestions={suggestions}
          selectedCategoryId={selectedCategoryId}
          onCategoryChange={setSelectedCategoryId}
          onTagClick={onAdd}
          disabledTagIds={[...selectedIds]}
          emptyText='タグが見つかりません'
        />
      </div>
      <TagSelectedPanel tags={tags} onRemove={onRemove} className='h-auto' />
    </div>
  );
}

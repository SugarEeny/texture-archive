import { useState, useMemo } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PanelSliderLayout } from './PanelSliderLayout';
import { cn } from '@/lib/utils';
import { TagCandidatePanel } from './TagCandidatePanel';
import { TagSelectedPanel } from './TagSelectedPanel';
import { useOrderedTags } from '../../hooks/useOrderedTags';
import type { TagSuggestion, TagCategory } from '../../services/api';
import type { FileSlot } from '../../utils/fileUtils';

type TagEntry = NonNullable<FileSlot['tags']>[number];

interface Props {
  slot: FileSlot;
  allTags: TagSuggestion[];
  tagCategories: TagCategory[];
  mainTags: TagEntry[];
  onUpdate: (id: string, changes: Partial<FileSlot>) => void;
  isModified?: boolean;
  onReset?: () => void;
}

export function VariantTagSection({
  slot,
  allTags,
  tagCategories,
  mainTags,
  onUpdate,
  isModified,
  onReset
}: Props) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null | undefined>(
    undefined
  );
  const [filterText, setFilterText] = useState('');
  const tags = useMemo(() => slot.tags ?? [], [slot.tags]);

  const selectedTagIds = useMemo(
    () => new Set(tags.map((t) => t.id).filter((id): id is number => id !== null)),
    [tags]
  );

  const orderedTags = useOrderedTags(allTags);
  const suggestions = useMemo(() => {
    const q = filterText.trim();
    return orderedTags
      .filter((t) => !selectedTagIds.has(t.id))
      .filter((t) =>
        selectedCategoryId === undefined
          ? true
          : selectedCategoryId === null
            ? t.categoryId === null
            : t.categoryId === selectedCategoryId
      )
      .filter((t) => !q || includesMatch(t.name, q));
  }, [orderedTags, selectedCategoryId, selectedTagIds, filterText]);

  const categories = [
    { id: undefined, name: '全て' },
    { id: null, name: '未分類' },
    ...tagCategories.map((c) => ({ id: c.id, name: c.name }))
  ];

  const handleTagClick = (tag: TagSuggestion) => {
    onUpdate(slot.id, {
      tags: [...tags, { id: tag.id, name: tag.name, primaryParentTitle: tag.primaryParentTitle }]
    });
  };

  const handleRemove = (index: number) => {
    onUpdate(slot.id, { tags: tags.filter((_, i) => i !== index) });
  };

  const emptyText = filterText.trim() ? 'タグが見つかりませんでした' : 'タグが存在しません';

  return (
    <div className='py-5 space-y-4'>
      <div className='flex items-center justify-between'>
        <div className='flex items-center gap-1.5'>
          <p
            className={cn(
              'text-xs font-semibold uppercase tracking-wide',
              isModified ? 'text-warning' : 'text-muted-foreground'
            )}
          >
            タグ
          </p>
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
        {mainTags.length > 0 && (
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='h-6 text-xs px-2'
            onClick={() => onUpdate(slot.id, { tags: [...mainTags] })}
          >
            メインと同じタグを設定
          </Button>
        )}
      </div>
      <PanelSliderLayout
        rightLabel='選択済み'
        rightCount={tags.length}
        left={
          <TagCandidatePanel
            categories={categories}
            suggestions={suggestions}
            selectedCategoryId={selectedCategoryId}
            onCategoryChange={setSelectedCategoryId}
            onTagClick={handleTagClick}
            filterText={filterText}
            onFilterChange={setFilterText}
            emptyText={emptyText}
            tagPrefix='+ '
          />
        }
        right={<TagSelectedPanel tags={tags} onRemove={handleRemove} />}
      />
    </div>
  );
}

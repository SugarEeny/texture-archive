import { useState, useCallback, useMemo } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { FilterSegment } from '../../master/filter/FilterSegment';
import { TagCategoryBrowser } from '../../common/TagCategoryBrowser';
import { useOrderedTags } from '../../../hooks/useOrderedTags';
import type { TagSuggestion, TagCategory } from '../../../services/api';
import type { FilterState } from '../../../types/ui';

interface FilterTagSectionProps {
  filter: FilterState;
  onFilterChange: (partial: Partial<FilterState>) => void;
  allTags: TagSuggestion[];
  tagCategories: TagCategory[];
}

const MODE_OPTIONS = [
  { value: 'include', label: '含む' },
  { value: 'exclude', label: '除外', tone: 'destructive' as const }
];

export function FilterTagSection({
  filter,
  onFilterChange,
  allTags,
  tagCategories
}: FilterTagSectionProps) {
  const { includeTags, excludeTags } = filter;
  const [tagSearch, setTagSearch] = useState('');
  const [activeMode, setActiveMode] = useState<'include' | 'exclude'>('include');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null | undefined>(
    undefined
  );

  // includes() の線形走査を避けるため Set 化してメモ化する
  const includeSet = useMemo(() => new Set(includeTags), [includeTags]);
  const excludeSet = useMemo(() => new Set(excludeTags), [excludeTags]);

  const orderedTags = useOrderedTags(allTags);
  const filteredTags = useMemo(
    () =>
      orderedTags.filter((t) => {
        const matchesCategory =
          selectedCategoryId === undefined
            ? true
            : selectedCategoryId === null
              ? t.categoryId === null
              : t.categoryId === selectedCategoryId;
        const matchesSearch = !tagSearch.trim() || t.name.includes(tagSearch.trim());
        return matchesCategory && matchesSearch;
      }),
    [orderedTags, selectedCategoryId, tagSearch]
  );

  const handleModeChange = useCallback((value: string | null) => {
    setActiveMode(value === 'exclude' ? 'exclude' : 'include');
  }, []);

  const handleTagClick = useCallback(
    (tag: TagSuggestion) => {
      if (activeMode === 'include') {
        if (includeTags.includes(tag.id)) {
          onFilterChange({ includeTags: includeTags.filter((id) => id !== tag.id) });
        } else {
          onFilterChange({
            includeTags: [...includeTags, tag.id],
            excludeTags: excludeTags.filter((id) => id !== tag.id)
          });
        }
      } else {
        if (excludeTags.includes(tag.id)) {
          onFilterChange({ excludeTags: excludeTags.filter((id) => id !== tag.id) });
        } else {
          onFilterChange({
            excludeTags: [...excludeTags, tag.id],
            includeTags: includeTags.filter((id) => id !== tag.id)
          });
        }
      }
    },
    [activeMode, includeTags, excludeTags, onFilterChange]
  );

  const getTagVariant = useCallback(
    (tag: TagSuggestion) => {
      if (includeSet.has(tag.id)) return 'include' as const;
      if (excludeSet.has(tag.id)) return 'exclude' as const;
      return 'default' as const;
    },
    [includeSet, excludeSet]
  );

  const categories = [
    { id: undefined, name: '全て' },
    { id: null, name: '未分類' },
    ...tagCategories.map((c) => ({ id: c.id, name: c.name }))
  ];

  return (
    <div className='space-y-2'>
      {/* 検索 input + 追加先の切替 */}
      <div className='flex items-center gap-2'>
        <div className='relative flex-1'>
          <Search
            aria-hidden='true'
            className='pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground'
          />
          <Input
            type='text'
            value={tagSearch}
            onChange={(e) => setTagSearch(e.target.value)}
            placeholder='タグを検索'
            className='pl-8'
          />
        </div>
        <FilterSegment
          label='タグの追加先'
          size='sm'
          options={MODE_OPTIONS}
          value={activeMode}
          onChange={handleModeChange}
        />
      </div>

      <TagCategoryBrowser
        categories={categories}
        suggestions={filteredTags}
        selectedCategoryId={selectedCategoryId}
        onCategoryChange={setSelectedCategoryId}
        onTagClick={handleTagClick}
        getTagVariant={getTagVariant}
        showVariantMarks
      />
    </div>
  );
}

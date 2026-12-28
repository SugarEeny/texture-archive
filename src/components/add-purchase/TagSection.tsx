import { useCallback } from 'react';
import { SectionHeading } from './SectionHeading';
import { TagCandidatePanel } from './TagCandidatePanel';
import { TagSelectedPanel } from './TagSelectedPanel';
import { PanelSliderLayout } from './PanelSliderLayout';
import type React from 'react';
import type { TagSuggestion, TagCategory } from '../../services/api';

interface FormApi {
  tagCategories: TagCategory[];
  tags: { id: number | null; name: string; primaryParentTitle?: string | null }[];
  tagInput: string;
  tagSuggestions: TagSuggestion[];
  selectedTagCategoryId: number | null | undefined;
  setSelectedTagCategoryId: (v: number | null | undefined) => void;
  setTagInput: (v: string) => void;
  handleTagKeyDown: (e: React.KeyboardEvent) => void;
  handleTagSuggestionClick: (tag: TagSuggestion) => void;
  removeTag: (index: number) => void;
}

interface Props {
  form: FormApi;
  isModified?: boolean;
  onReset?: () => void;
}

export function TagSection({ form, isModified, onReset }: Props) {
  const categories = [
    { id: undefined, name: '全て' },
    { id: null, name: '未分類' },
    ...form.tagCategories.map((c) => ({ id: c.id, name: c.name }))
  ];

  const handleTagClick = useCallback(
    (tag: TagSuggestion) => {
      form.handleTagSuggestionClick(tag);
    },
    [form]
  );

  const emptyText = form.tagInput.trim() ? 'タグが見つかりませんでした' : 'タグが存在しません';

  return (
    <div className='py-5 space-y-4'>
      <SectionHeading isModified={isModified} onReset={onReset}>
        タグ
      </SectionHeading>
      <PanelSliderLayout
        rightLabel='選択済み'
        rightCount={form.tags.length}
        left={
          <TagCandidatePanel
            categories={categories}
            suggestions={form.tagSuggestions}
            selectedCategoryId={form.selectedTagCategoryId}
            onCategoryChange={form.setSelectedTagCategoryId}
            onTagClick={handleTagClick}
            filterText={form.tagInput}
            onFilterChange={form.setTagInput}
            onFilterKeyDown={form.handleTagKeyDown}
            emptyText={emptyText}
            tagPrefix='+ '
          />
        }
        right={<TagSelectedPanel tags={form.tags} onRemove={form.removeTag} />}
      />
    </div>
  );
}

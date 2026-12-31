import { useMemo } from 'react';
import type { TagCategory, TagSuggestion } from '../../../services/api';
import type { SimilarTag } from '../../../utils/tagInbox/similarTags';
import type { ParentTagsApi } from '../../../hooks/useParentTags';
import { cn } from '../../../lib/utils';
import { TagAdultField } from '../../master/TagAdultField';
import { TagParentPanel } from '../../master/TagParentPanel';
import { TagCategorySelect } from './TagCategorySelect';
import { TagTargetSelect } from './TagTargetSelect';

interface RegisterProps {
  tags: readonly TagSuggestion[];
  parentTags: ParentTagsApi;
  categories: readonly TagCategory[];
  categoryId: number | null;
  onCategoryChange: (id: number | null) => void;
  adult: boolean;
  onAdultChange: (adult: boolean) => void;
}

/** 新しく登録: 分類・親タグ・成人向け。まとめて登録するときは、選んだ全部に同じものを付ける */
export function TagRegisterFields({
  tags,
  parentTags,
  categories,
  categoryId,
  onCategoryChange,
  adult,
  onAdultChange
}: RegisterProps) {
  const { parents, primaryId, addParent, removeParent, setPrimaryId } = parentTags;
  const parentOptions = useMemo(() => {
    const chosen = new Set(parents.map((t) => t.id));
    return tags.filter((t) => !chosen.has(t.id));
  }, [tags, parents]);

  return (
    <div className='flex flex-col gap-2'>
      <span className='text-xs font-medium'>分類</span>
      <TagCategorySelect
        label='分類'
        categories={categories}
        value={categoryId}
        onChange={onCategoryChange}
      />
      <span className='mt-2 text-xs font-medium'>親タグ（任意・複数可）</span>
      <TagTargetSelect
        label='親タグを追加'
        optional
        selected={null}
        options={parentOptions}
        onSelect={addParent}
      />
      {parents.length > 0 && (
        <TagParentPanel
          tags={parents}
          primaryId={primaryId}
          onRemove={removeParent}
          onSetPrimary={setPrimaryId}
          className='h-auto max-h-40'
        />
      )}
      <div className='mt-2'>
        <TagAdultField value={adult} onChange={onAdultChange} />
      </div>
    </div>
  );
}

interface AliasProps {
  tags: readonly TagSuggestion[];
  target: { id: number; name: string } | null;
  onTargetChange: (tag: { id: number; name: string }) => void;
  similar: readonly SimilarTag[];
}

/** 別名にする: まとめ先の既存タグ。似ているタグは 1 回押すだけで選べる */
export function TagAliasFields({ tags, target, onTargetChange, similar }: AliasProps) {
  return (
    <div className='flex flex-col gap-2'>
      <span className='text-xs font-medium'>まとめ先の既存タグ</span>
      <TagTargetSelect
        label='まとめ先の既存タグ'
        selected={target}
        options={tags}
        onSelect={({ id, name }) => onTargetChange({ id, name })}
      />
      {similar.length > 0 && (
        <div className='flex flex-wrap items-center gap-2'>
          <span className='text-xs font-medium text-muted-foreground'>似ているタグ</span>
          {similar.map(({ id, name }) => (
            <button
              key={id}
              type='button'
              aria-pressed={target?.id === id}
              onClick={() => onTargetChange({ id, name })}
              className={cn(
                'h-7 max-w-full truncate rounded-full px-3 text-xs font-medium',
                target?.id === id ? 'bg-primary-soft text-primary' : 'bg-muted hover:bg-accent'
              )}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

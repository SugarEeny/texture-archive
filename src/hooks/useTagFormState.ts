import { useState, useMemo, useCallback } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import type { ParentTagEntry } from '@/components/master/TagParentPanel';
import { useOrderedTags } from '@/hooks/useOrderedTags';
import { useParentTags } from '@/hooks/useParentTags';
import type { AliasChipsApi } from '@/hooks/useAliasChips';
import type { TagImagePickApi, TagImageChange } from '@/hooks/useTagImagePick';
import type { TagCategoryWithCount, TagDetail, TagSuggestion } from '@/services/api';

export interface InitialValues {
  id: number;
  name: string;
  categoryId: number | null;
  primaryParentId: number | null;
  parentIds: number[];
  aliases?: string[];
  /** タグ画像（data 相対パス）。画像欄の初期表示に使う */
  iconPath?: string | null;
  adult?: boolean;
}

export interface SubmitData {
  name: string;
  categoryId: number | null;
  primaryParentId: number | null;
  parentIds: number[];
  adult: boolean;
  /** 別名を触っていなければ付かない（サーバーは省略時に既存の別名へ触らない） */
  aliases?: string[];
  /** 画像を触っていなければ付かない */
  image?: TagImageChange;
  /** 名前・カテゴリー・親・別名のどれかが変わったか（false なら画像だけの変更なので PUT は不要） */
  fieldsChanged: boolean;
}

interface Params {
  categories: TagCategoryWithCount[];
  allTags: TagDetail[];
  initialValues?: InitialValues;
  onSubmit: (data: SubmitData) => Promise<void>;
  /** 別名パネルの状態。dirty / 妥当性 / 送信内容だけをここへ合流させる（→ useAliasChips） */
  aliases?: Pick<AliasChipsApi, 'isDirty' | 'isValid' | 'submitAliases'>;
  /** 画像欄の状態（編集時のみ。→ useTagImagePick）。dirty と送信内容だけを合流させる */
  image?: Pick<TagImagePickApi, 'isDirty' | 'change'>;
}

/**
 * TagFormDialog のフォーム状態（入力値・親タグ選択・候補の導出・送信）をまとめて持つ。
 * 呼び出し側は `key` による再マウントで初期値を固定する設計のため、
 * 初期値系の依存配列は意図的に固定している（依存を「正しく」しないこと）。
 */
export function useTagFormState({
  categories,
  allTags,
  initialValues,
  onSubmit,
  aliases,
  image
}: Params) {
  const [name, setName] = useState(initialValues?.name ?? '');
  const [categoryId, setCategoryId] = useState<number | null>(initialValues?.categoryId ?? null);
  const [adult, setAdult] = useState(initialValues?.adult ?? false);
  const [filterText, setFilterText] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null | undefined>(
    undefined
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 保存の失敗（PUT・画像）。次の保存を始めたら消す
  const [submitError, setSubmitError] = useState<string | null>(null);

  const initialParents: ParentTagEntry[] = useMemo(() => {
    if (!initialValues?.parentIds?.length) return [];
    return initialValues.parentIds
      .map((id) => allTags.find((t) => t.id === id))
      .filter((t): t is TagDetail => !!t)
      .map((t) => ({ id: t.id, name: t.name, primaryParentTitle: t.primaryParentTitle }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const {
    parents: parentEntries,
    primaryId,
    addParent,
    removeParent: handleRemove,
    setPrimaryId: handleSetPrimary
  } = useParentTags(initialParents, initialValues?.primaryParentId ?? null);

  const candidateCategories = useMemo(
    () => [
      { id: undefined, name: '全て' },
      { id: null, name: '未分類' },
      ...categories.map((c) => ({ id: c.id as number | null | undefined, name: c.name }))
    ],
    [categories]
  );

  const orderedTags = useOrderedTags(allTags);
  const suggestions: TagSuggestion[] = useMemo(() => {
    const parentIds = new Set(parentEntries.map((e) => e.id));
    const q = filterText.trim();
    return orderedTags
      .filter((t) => t.id !== initialValues?.id) // 自身を除外
      .filter((t) => !parentIds.has(t.id))
      .filter((t) =>
        selectedCategoryId === undefined
          ? true
          : selectedCategoryId === null
            ? t.categoryId === null
            : t.categoryId === selectedCategoryId
      )
      .filter((t) => !q || includesMatch(t.name, q));
  }, [orderedTags, parentEntries, filterText, selectedCategoryId, initialValues?.id]);

  const handleTagClick = useCallback(
    (tag: TagSuggestion) => {
      addParent(tag);
      setFilterText('');
    },
    [addParent]
  );

  const aliasesDirty = aliases?.isDirty ?? false;

  const fieldsChanged = useMemo(() => {
    if (!initialValues) return true;
    if (aliasesDirty) return true;
    const nameChanged = name.trim() !== initialValues.name;
    const catChanged = categoryId !== initialValues.categoryId;
    const primChanged = primaryId !== initialValues.primaryParentId;
    const parentIds = parentEntries
      .map((e) => e.id)
      .sort()
      .join(',');
    const origIds = [...initialValues.parentIds].sort().join(',');
    const adultChanged = adult !== (initialValues.adult ?? false);
    return nameChanged || catChanged || primChanged || adultChanged || parentIds !== origIds;
  }, [name, categoryId, primaryId, adult, parentEntries, initialValues, aliasesDirty]);

  // 画像だけの変更でも保存できる
  const hasChanges = fieldsChanged || (image?.isDirty ?? false);

  const isValid = name.trim().length > 0 && (aliases?.isValid ?? true);

  async function handleSubmit() {
    if (!isValid) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit({
        name: name.trim(),
        categoryId,
        primaryParentId: primaryId,
        parentIds: parentEntries.map((e) => e.id),
        adult,
        // 未変更なら submitAliases が undefined になり、キーごと落ちる
        ...(aliases?.submitAliases && { aliases: aliases.submitAliases }),
        ...(image?.change && { image: image.change }),
        fieldsChanged
      });
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : '保存に失敗しました');
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    name,
    setName,
    categoryId,
    setCategoryId,
    adult,
    setAdult,
    filterText,
    setFilterText,
    selectedCategoryId,
    setSelectedCategoryId,
    isSubmitting,
    submitError,
    parentEntries,
    primaryId,
    candidateCategories,
    suggestions,
    handleTagClick,
    handleRemove,
    handleSetPrimary,
    hasChanges,
    isValid,
    handleSubmit
  };
}

import React, { useState, useCallback, useMemo } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import { api, TagSuggestion } from '../services/api';
import { useTagData } from '../contexts/useTagData';
import { isImeKeyEvent } from '../utils/imeGuard';
import { isSameEntityName } from '../utils/entityNameMatch';
import { invalidateFilterTagData } from './useFilterTagData';
import { useOrderedTags } from './useOrderedTags';

export interface TagEntry {
  id: number | null;
  name: string;
  primaryParentTitle?: string | null;
}

export function useTagForm(setError: (msg: string | null) => void) {
  const [tags, setTags] = useState<TagEntry[]>([]);
  const [tagInput, setTagInput] = useState('');
  const { allTags, tagCategories, addTagLocal } = useTagData();
  const orderedTags = useOrderedTags(allTags);
  const [selectedTagCategoryId, setSelectedTagCategoryId] = useState<number | null | undefined>(
    undefined // undefined = 「全て」タブ
  );
  const [newTagDialog, setNewTagDialog] = useState<{
    open: boolean;
    name: string;
    categoryId: number | null;
    parentIds: number[];
  } | null>(null);

  const tagSuggestions = useMemo(() => {
    const currentNames = new Set(tags.map((t) => t.name));
    const q = tagInput.trim();
    return (
      orderedTags
        .filter((t) => !currentNames.has(t.name))
        .filter((t) =>
          selectedTagCategoryId === undefined
            ? true
            : selectedTagCategoryId === null
              ? t.categoryId === null
              : t.categoryId === selectedTagCategoryId
        )
        // 別名でも引ける。統合・分割で旧名を別名に落とす運用をしているので、
        // 旧名しか覚えていない入力でも候補に出したい
        .filter((t) => !q || includesMatch(t.name, q) || t.aliases.some((a) => includesMatch(a, q)))
    );
  }, [orderedTags, tags, tagInput, selectedTagCategoryId]);

  const removeTag = useCallback((index: number) => {
    setTags((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleTagKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !isImeKeyEvent(e)) {
        e.preventDefault();
        const trimmed = tagInput.trim();
        if (!trimmed) return;
        if (tags.some((t) => isSameEntityName(t.name, trimmed))) {
          setTagInput('');
          return;
        }
        // 母集団は**絞り込み前の全件**にする。カテゴリタブや検索で候補から消えているだけの
        // 既存タグを「新規」と判定すると、409 で行き止まるか同名タグが増える。
        // 照合の順序はサーバの resolveTagIds と同じ「別名 → タイトル」。逆にすると
        // 分割で消した旧名がタイトル側に復活し得る。
        // 別名が複数タグに割れているとき（1表記→N タグ）は1つに決められないので受けない —
        // 候補一覧には出るので、そこから選ばせる
        const aliasHits = allTags.filter((t) =>
          t.aliases.some((a) => isSameEntityName(a, trimmed))
        );
        const exactMatch =
          aliasHits.length === 1
            ? aliasHits[0]
            : aliasHits.length === 0
              ? allTags.find((t) => isSameEntityName(t.name, trimmed))
              : undefined;
        if (exactMatch) {
          setTags((prev) => [
            ...prev,
            {
              id: exactMatch.id,
              name: exactMatch.name,
              primaryParentTitle: exactMatch.primaryParentTitle
            }
          ]);
          setTagInput('');
        } else if (aliasHits.length > 1) {
          // 割れている別名。新規作成へ回すと assertTitleNotAliased で 409 になるだけなので、
          // 入力は残したまま候補から選んでもらう
          return;
        } else {
          setNewTagDialog({ open: true, name: trimmed, categoryId: null, parentIds: [] });
        }
      }
      if (e.key === 'Backspace' && !tagInput && tags.length > 0) {
        setTags((prev) => prev.slice(0, -1));
      }
    },
    [tagInput, tags, allTags]
  );

  const handleTagSuggestionClick = useCallback(
    (suggestion: TagSuggestion) => {
      if (!tags.some((t) => t.name === suggestion.name)) {
        setTags((prev) => [
          ...prev,
          {
            id: suggestion.id,
            name: suggestion.name,
            primaryParentTitle: suggestion.primaryParentTitle
          }
        ]);
      }
      setTagInput('');
    },
    [tags]
  );

  const handleNewTagConfirm = useCallback(
    async (name: string, categoryId: number | null, parentIds: number[]) => {
      try {
        // タグのマスタ画面と同じく、最初に選んだ親を主の親（名前の横に出る親）にする
        const primaryParentId = parentIds[0] ?? null;
        const primaryParentTitle = allTags.find((t) => t.id === primaryParentId)?.name ?? null;
        const created = await api.createTag({ name, categoryId, parentIds, primaryParentId });
        setTags((prev) => [...prev, { id: created.id, name: created.name, primaryParentTitle }]);
        addTagLocal({
          id: created.id,
          name: created.name,
          categoryId: created.categoryId,
          primaryParentTitle,
          parentIds,
          // 作ったばかりのタグに別名は無い
          aliases: [],
          usageCount: 0
        });
        // 作品一覧の絞り込みは別に一覧を持っている
        invalidateFilterTagData();
        setTagInput('');
        setNewTagDialog(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : '新規タグの作成に失敗しました');
        // 握り潰すと NewTagDialog の catch が走らず isSubmitting が戻らないため、
        // ボタンが「作成中...」のまま固まる（エラー文言はモーダルの裏に出る）。
        // ページ側の表示は残しつつ、ダイアログにも失敗を伝える
        throw err;
      }
    },
    [setError, addTagLocal, allTags]
  );

  /** タグ入力欄を経由しない導線（メタデータ取り込み等）から新規タグ作成を開く */
  const openNewTagDialog = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setNewTagDialog({ open: true, name: trimmed, categoryId: null, parentIds: [] });
  }, []);

  const closeNewTagDialog = useCallback(() => setNewTagDialog(null), []);

  const resetTags = useCallback(() => {
    setTags([]);
    setTagInput('');
  }, []);

  return {
    tags,
    setTags,
    tagInput,
    setTagInput,
    allTags,
    tagSuggestions,
    tagCategories,
    selectedTagCategoryId,
    setSelectedTagCategoryId,
    newTagDialog,
    handleNewTagConfirm,
    openNewTagDialog,
    closeNewTagDialog,
    removeTag,
    handleTagKeyDown,
    handleTagSuggestionClick,
    resetTags
  };
}

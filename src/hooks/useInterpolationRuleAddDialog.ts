import { useMemo, useState } from 'react';
import { useTagData } from '../contexts/useTagData';
import { formatTagName } from '../utils/tagUtils';
import type { TagSuggestion } from '../services/api';
import type { ImageInterpolation, ImageInterpolationRule } from '../types/viewer';

interface Params {
  onAdd: (rule: ImageInterpolationRule) => void;
  /** 追加・キャンセル後に閉じる */
  onDone: () => void;
}

/**
 * 補間ルール追加ダイアログのロジック（タグの絞り込み・選択・確定）。
 *
 * 開くたびに状態を捨てたいので、リセット処理は持たない。
 * 呼び出し側（ViewerInterpolationSection）が開いている間だけマウントする。
 */
export function useInterpolationRuleAddDialog({ onAdd, onDone }: Params) {
  const { allTags, tagCategories } = useTagData();
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null | undefined>(
    undefined
  );
  const [selectedTag, setSelectedTag] = useState<TagSuggestion | null>(null);
  // 既定は「なし」。全体設定が「滑らか」なので、ルールを足す動機はほぼ
  // 「ドット絵だけ補間を切りたい」側にある（逆向きのルールも選べば作れる）
  const [interpolation, setInterpolation] = useState<ImageInterpolation>('pixelated');

  const categories = useMemo(
    () => [
      { id: undefined as number | null | undefined, name: '全て' },
      { id: null as number | null | undefined, name: '未分類' },
      ...tagCategories.map((c) => ({ id: c.id as number | null | undefined, name: c.name }))
    ],
    [tagCategories]
  );

  const suggestions = useMemo(
    () =>
      allTags
        .filter((t) =>
          selectedCategoryId === undefined
            ? true
            : selectedCategoryId === null
              ? t.categoryId === null
              : t.categoryId === selectedCategoryId
        )
        // よく使うタグほど上に出す（ルールを付けたいのは大抵よく使うタグ）
        .sort((a, b) => b.usageCount - a.usageCount),
    [allTags, selectedCategoryId]
  );

  const submit = () => {
    if (!selectedTag) return;
    onAdd({
      tagId: selectedTag.id,
      // 表示名はここで固める。タグが後で消えても行の見出しを出せるようにするため
      tagTitle: formatTagName(selectedTag.name, selectedTag.primaryParentTitle),
      interpolation
    });
    onDone();
  };

  return {
    categories,
    suggestions,
    selectedCategoryId,
    setSelectedCategoryId,
    selectedTag,
    setSelectedTag,
    interpolation,
    setInterpolation,
    canAdd: selectedTag !== null,
    submit
  };
}

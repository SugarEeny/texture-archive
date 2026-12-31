import { useMemo } from 'react';
import { sortTagsByOrder } from '../utils/tagOrder';
import { useTagOrder } from '../utils/tagOrderSettingStore';

/**
 * タグの候補を設定の「タグの並び順」で並べる。候補を出す所は必ずこれを通す。
 * 絞り込み（検索・カテゴリー）より前に 1 回だけ並べ、文字を打つたびに並べ直さない。
 */
export function useOrderedTags<T extends { id: number; name: string; usageCount: number }>(
  tags: readonly T[]
): T[] {
  const order = useTagOrder();
  return useMemo(() => sortTagsByOrder(tags, order), [tags, order]);
}

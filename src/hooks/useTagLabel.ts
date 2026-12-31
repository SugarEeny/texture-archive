import { useCallback } from 'react';
import { useTagData } from '../contexts/useTagData';
import { formatTagName, sharedTagNames } from '../utils/tagUtils';

/**
 * タグの表示名を作る関数。同名のタグがほかにあるときだけ親の名前を添える。
 * 同名かどうかは、見ている人に見えるタグの一覧だけで決める（見えないタグがあることを伝えない）。
 */
export function useTagLabel() {
  const shared = sharedTagNames(useTagData().allTags);
  return useCallback(
    (tag: { name: string; primaryParentTitle?: string | null }) => formatTagName(tag, shared),
    [shared]
  );
}

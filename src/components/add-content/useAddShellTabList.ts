import { useMemo } from 'react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import type { FileSlot } from '../../utils/fileUtils';
import { buildAddShellTabs, type ShellDraftSource } from '../../utils/shellTabs';

/**
 * 追加ページの全幅タブ行のタブ一覧（スロット + 記事の下書き）。
 * 記事は一覧側の Context（打鍵で変わらない要約）だけを読む。
 * 挿入元の区画名もここから引く（タブ行と必ず同じ名前・番号にする）
 */
export function useAddShellTabList(fileSlots: readonly FileSlot[]) {
  const { items } = useArticleDraftsList();
  return useMemo(() => {
    const drafts = items.map((i): ShellDraftSource => ({
      key: i.key,
      target: i.target,
      articleId: i.articleId,
      removed: i.removed,
      label: i.label,
      dirty: i.dirty
    }));
    return buildAddShellTabs({ fileSlots, drafts });
  }, [fileSlots, items]);
}

import { useCallback } from 'react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';

/**
 * 採録の取り込みで組んだ下書きを、下書きの一覧へ反映する口（追加 / 編集の Shell が採録の配線へ渡す）。
 * **空の配列でも呼ぶ**: 人が触っていない採録由来の下書きは消え（解除 / 記事本文だけ外した再確定）、
 * 触った下書きは残る。説明文は下書きにしない（基本情報の紹介文欄へ入る）
 */
export function useApplyCollectedDrafts() {
  const { actions } = useArticleDraftsList();
  const { applyCollected } = actions;
  return useCallback(
    (drafts: readonly ArticleDraft[]) => {
      applyCollected(
        'collectedPost',
        drafts.filter((d) => d.origin === 'collectedPost')
      );
    },
    [applyCollected]
  );
}

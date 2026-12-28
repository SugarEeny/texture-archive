import { useCallback, useEffect, useMemo, useState } from 'react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { saveArticleDrafts } from '../../services/articles/saveArticleDrafts';
import {
  summarizeDraftChanges,
  validateDrafts,
  type DraftChangeSummary
} from '../../utils/articleDrafts/articleDraftSummary';
import { logger } from '../../utils/logger';
import { api } from '../../services/api';
import type { ContentDetail } from '../../types/ui';
import type { FileSlot } from '../../utils/fileUtils';
import { buildTaResolveContext } from '../../utils/markdown/buildTaResolveContext';
import {
  buildEditInsertSources,
  type EditSlotLike,
  type SlotLabelOf
} from '../../utils/articleDrafts/insertSources';
import { useArticleTab } from './useArticleTab';
import { useApplyCollectedDrafts } from './useApplyCollectedDrafts';
import type { BeforeEnqueue } from '../addForm/submitContent';

interface Params {
  /** 作品の PUT の後・アップロードの enqueue の前に走らせる処理の登録口（useEditPageBase） */
  setBeforeEnqueue?: (fn: BeforeEnqueue | null) => void;
  setError: (msg: string | null) => void;
  /** 記事の作品（本体）。挿入元の保存済みの区画とプレビューの解決表に使う */
  content: ContentDetail;
  existingSlots: readonly EditSlotLike[];
  /** これから足すファイル（`allNewFileSlots`）。保存前の参照の挿入元になる */
  newFileSlots: readonly FileSlot[];
  /** タブ行の名前（区画名をタブ行と同じにする） */
  labelOf?: SlotLabelOf;
}

/** 記事が保存できなかったときの文言（作品情報は保存済みで、アップロードは始めていない） */
export function articleSaveFailedMessage(headings: readonly string[]): string {
  return `作品情報は保存しましたが、記事「${headings.join('、')}」を保存できませんでした。ファイルのアップロードはまだ始めていません。もう一度「更新する」を押してください`;
}

/**
 * 編集ページの記事まわり（Shell の内側で使う。一覧側の Context だけを読むので打鍵では再レンダーされない）。
 * - dirty: 保存で何かが起きる下書きがあるか
 * - 確認を開く前の検証と、確認モーダル用の要約（本文は含めない）
 * - 保存: 作品の PUT の後・enqueue の前に送る。**失敗したら throw する**（アップロードを始める前に止め、
 *   既存の ErrorBanner に出す）。成功分は applySaved で進むので、再度の「更新する」では失敗分だけが送られる
 */
export function useEditShellArticles({
  setBeforeEnqueue,
  setError,
  content,
  existingSlots,
  newFileSlots,
  labelOf
}: Params) {
  const { items, actions } = useArticleDraftsList();
  const sections = useMemo(
    () => buildEditInsertSources({ content, existingSlots, newFileSlots, labelOf }),
    [content, existingSlots, newFileSlots, labelOf]
  );
  const tab = useArticleTab(sections);
  const applyCollectedDrafts = useApplyCollectedDrafts();
  const { openTab } = tab;
  // 記事編集ページと同じ解決表（ta:page/N が既存のファイルで描ける）。identity を固定する
  const taCtx = useMemo(() => buildTaResolveContext(content, api.getContentPageUrl), [content]);
  const dirty = items.some((i) => i.dirty);
  const [summary, setSummary] = useState<DraftChangeSummary | null>(null);

  /** 確認を開く前に呼ぶ。落ちたら false（確認は開かない）で、先頭の問題を setError に出す */
  const validateForConfirm = useCallback((): boolean => {
    const drafts = actions.getDrafts();
    // 本体の本文は検証しない（空にする保存はサーバーが 400 にし、保存失敗として出る）
    const issue = validateDrafts(drafts.filter((d) => d.target !== 'main'))[0];
    if (issue) {
      // 該当の下書きを開いて見せる
      openTab(issue.key);
      setError(`記事「${issue.heading}」: ${issue.message}`);
      return false;
    }
    setSummary(summarizeDraftChanges(drafts));
    return true;
  }, [actions, setError, openTab]);

  useEffect(() => {
    if (!setBeforeEnqueue) return;
    setBeforeEnqueue(async ({ contentId }) => {
      const { results, failures } = await saveArticleDrafts(contentId, actions.getDrafts());
      actions.applySaved(results);
      if (failures.length === 0) return;
      logger.warn('useEditShellArticles', '記事を保存できませんでした', {
        count: failures.length,
        messages: failures.map((f) => f.message)
      });
      throw new Error(articleSaveFailedMessage(failures.map((f) => f.heading)));
    });
    return () => setBeforeEnqueue(null);
  }, [setBeforeEnqueue, actions]);

  return { tab, taCtx, applyCollectedDrafts, dirty, validateForConfirm, confirmSummary: summary };
}

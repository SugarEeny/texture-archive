import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import {
  saveArticleDrafts,
  type ArticleSaveFailure
} from '../../services/articles/saveArticleDrafts';
import {
  draftHeading,
  summarizeDraftChanges,
  validateDrafts,
  type ArticleDraft,
  type DraftChangeSummary
} from '../../utils/articleDrafts/articleDraftSummary';
import { INITIAL_ARTICLE_DRAFTS } from '../../utils/articleDrafts/articleDraftsReducer';
import { logger } from '../../utils/logger';
import type { FileSlot } from '../../utils/fileUtils';
import { useArticleTab } from './useArticleTab';
import { buildAddInsertSources, type SlotLabelOf } from '../../utils/articleDrafts/insertSources';
import { withCollectedIds } from '../../utils/articleDrafts/withCollectedIds';
import { pickCarryoverDrafts } from '../../utils/articleDrafts/carryoverDrafts';
import type { BeforeEnqueue } from '../addForm/submitContent';

type Answer = 'retry' | 'skip';

interface Params {
  /** 作品の作成後・enqueue の前に走らせる処理の登録口（useAddPageBase） */
  setBeforeEnqueue?: (fn: BeforeEnqueue | null) => void;
  setError: (msg: string | null) => void;
  /** 挿入元（記事タブの左列）を作るための、今のスロットと作品形式 */
  fileSlots: readonly FileSlot[];
  contentTypeId: string;
  /** タブ行の名前（区画名をタブ行と同じにする） */
  labelOf?: SlotLabelOf;
}

/** 予期しない例外も、失敗として見せる（作品は作成済みなので投げない） */
function unexpectedFailures(drafts: readonly ArticleDraft[], e: unknown): ArticleSaveFailure[] {
  const message = e instanceof Error ? e.message : '記事を保存できませんでした';
  return drafts.map((d) => ({ key: d.key, heading: draftHeading(d), message }));
}

/**
 * 追加ページの記事まわり（Shell の内側で使う。一覧側の Context だけを読むので打鍵では再レンダーされない）。
 * - dirty: 保存で何かが起きる下書きがあるか（空の手書きの下書きは数えない）
 * - 確認を開く前の検証と、確認ダイアログ用の要約（本文は含めない）
 * - 保存: 作品の作成後・アップロードの enqueue の前に、削除 → 更新 → 作成の順で送る。
 *   失敗があれば再試行の確認で止め、「続ける」か成功で下書きを空にする。**例外は投げない**
 */
export function useAddShellArticles({
  setBeforeEnqueue,
  setError,
  fileSlots,
  contentTypeId,
  labelOf
}: Params) {
  const { items, actions } = useArticleDraftsList();
  const sections = useMemo(
    () => buildAddInsertSources(fileSlots, contentTypeId, labelOf),
    [fileSlots, contentTypeId, labelOf]
  );
  const tab = useArticleTab(sections);
  const { openTab, closeTab } = tab;
  const dirty = items.some((i) => i.dirty);
  const [summary, setSummary] = useState<DraftChangeSummary | null>(null);
  const [failures, setFailures] = useState<readonly ArticleSaveFailure[] | null>(null);
  const [retrying, setRetrying] = useState(false);
  const answerRef = useRef<((a: Answer) => void) | null>(null);
  // 保存の関数は 1 度だけ登録するので、最新のスロットは ref 越しに読む
  const slotsRef = useRef(fileSlots);
  useEffect(() => {
    slotsRef.current = fileSlots;
  });

  /** 確認を開く前に呼ぶ。落ちたら false（確認は開かない）で、先頭の問題を setError に出す */
  const validateForConfirm = useCallback((): boolean => {
    const drafts = actions.getDrafts();
    const issue = validateDrafts(drafts)[0];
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
    const ask = (f: readonly ArticleSaveFailure[]) =>
      new Promise<Answer>((resolve) => {
        answerRef.current = resolve;
        setRetrying(false);
        setFailures(f);
      });
    setBeforeEnqueue(async ({ contentId }) => {
      // 手書きの下書きが採録の参照を含むなら collectedId を付ける（保存時に本文から判定）
      let pending = withCollectedIds(actions.getDrafts(), slotsRef.current);
      for (;;) {
        let failed: readonly ArticleSaveFailure[];
        try {
          const saved = await saveArticleDrafts(contentId, pending);
          actions.applySaved(saved.results);
          failed = saved.failures;
        } catch (e) {
          logger.error('useAddShellArticles', '記事の保存で予期しない例外', { error: String(e) });
          failed = unexpectedFailures(pending, e);
        }
        if (failed.length === 0) break;
        logger.warn('useAddShellArticles', '記事を保存できませんでした', {
          count: failed.length,
          messages: failed.map((f) => f.message)
        });
        // 次の周は失敗した分だけ（stateRef の同期を待たず、手元の一覧から絞る）
        const failedKeys = new Set(failed.map((f) => f.key));
        pending = pending.filter((d) => failedKeys.has(d.key));
        if ((await ask(failed)) === 'skip') break;
      }
      answerRef.current = null;
      setFailures(null);
      setRetrying(false);
      actions.restore(INITIAL_ARTICLE_DRAFTS);
      // 次の作品の入力に戻る
      closeTab();
    });
    return () => {
      // 応答待ちの間に消えても、enqueue まで進める（作品だけ残してファイルが上がらないのを避ける）
      answerRef.current?.('skip');
      setBeforeEnqueue(null);
    };
  }, [setBeforeEnqueue, actions, closeTab]);

  const onRetry = useCallback(() => {
    setRetrying(true);
    answerRef.current?.('retry');
  }, []);
  const onSkip = useCallback(() => answerRef.current?.('skip'), []);

  /** ページ間の持ち越し用（イベント経路で呼ぶ。render 中には呼ばない） */
  const collectCarryoverDrafts = useCallback(
    () => pickCarryoverDrafts(actions.getDrafts()),
    [actions]
  );

  return {
    tab,
    collectCarryoverDrafts,
    dirty,
    validateForConfirm,
    confirmSummary: summary,
    failedDialogProps: {
      open: failures !== null,
      failures: failures ?? [],
      retrying,
      onRetry,
      onSkip
    }
  };
}

import { useCallback, useState } from 'react';
import { flushSync } from 'react-dom';
import { jumpToSet as focusSetRow } from './useCollectedFilesDialogParts';

export type ImportDialogTab = 'items' | 'ready' | 'article';

export interface ImportDialogTabs {
  tab: ImportDialogTab;
  /** 記事タブを一度でも開いたか。開くまで記事パネルは描かない（長い本文の整形を遅らせる） */
  articleSeen: boolean;
  select: (next: ImportDialogTab) => void;
  /** 「そのまま入る」へ移ってから、束の行へスクロール + フォーカスする */
  jumpToSet: (setId: number) => void;
}

/**
 * 記事本文のある採録のダイアログのタブ状態。PC は 要確認 | (そのまま入る / 記事プレビュー) の 2 列で、
 * 'items' は PC では「そのまま入る」と同じ見え方（左列は常に出る）。SP は 3 タブを 1 枚ずつ出す。
 */
export function useImportDialogTabs(): ImportDialogTabs {
  const [tab, setTab] = useState<ImportDialogTab>('items');
  const [articleSeen, setArticleSeen] = useState(false);

  const select = useCallback((next: ImportDialogTab) => {
    if (next === 'article') setArticleSeen(true);
    setTab(next);
  }, []);

  const jumpToSet = useCallback((setId: number) => {
    // 行は「そのまま入る」パネルの中。表示してから DOM を探す（同期でコミットさせる）
    flushSync(() => setTab('ready'));
    focusSetRow(setId);
  }, []);

  return { tab, articleSeen, select, jumpToSet };
}

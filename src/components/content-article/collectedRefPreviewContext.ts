import { createContext } from 'react';
import type { ArticleRefRow } from '../../utils/collected/articleRefFate';
import type { CollectedDialogFileSet } from '../../utils/collected/collectedTypes';

/**
 * 採録の記事本文プレビューで、`ta:<kind>/<n>` を採録の実ファイルへ解決するための情報。
 * Markdown の components は束の切替で作り直したくない（20 万文字の再パースになる）ので、
 * props でなく Context で MarkdownMedia へ渡す。null（既定）= 従来どおり（既存の記事ページは不変）
 */
export interface CollectedRefPreviewValue {
  /** 採録の束。無い（編集ページ）と参照は全部「束なし」扱い */
  sets?: readonly CollectedDialogFileSet[];
  /** 今の束の選択。渡したときだけ「取り込まれません」の印を出す（/inbox・編集ページは渡さない） */
  rows?: readonly ArticleRefRow[];
  /** 束が無い参照を「採録に無いファイル」と断定せず中立に言う（編集ページ） */
  neutralMissing?: boolean;
}

export const CollectedRefPreviewContext = createContext<CollectedRefPreviewValue | null>(null);

// ============================================
// Content Article Types
// ============================================
// 記事は作品（Content + article.md）なので、専用の API 型は持たない。ここに残るのは、
// 採録の記事本文から下書き（ArticleDraft）を作るときの入力の形だけ。
// 本文は Markdown で、記事内の画像は `ta:page/N` / `ta:file/N` で
// **その作品自身のファイル**だけを参照する（外部ホストの URL は描画しない）。

/** 下書きの初期値の入力。キー省略 = 空 / null = 無し */
export interface ContentArticleInput {
  title?: string | null;
  body?: string;
  sourceUrl?: string | null;
  publishedAt?: string | null;
  /** 採録から作る記事の出所（同じ採録の記事を二重に作らない判定に使う） */
  collectedId?: number;
}

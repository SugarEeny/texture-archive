/** 小説の項目の写し（抜粋・章名）の再計算結果から、書き直す行だけを選ぶ純粋関数 */

export interface ExcerptRow {
  listId: number;
  bookmarkId: number;
  excerpt: string | null;
  chapterTitle: string | null;
}

export interface ExcerptIncoming {
  bookmarkId: number;
  excerpt: string;
  chapterTitle: string | null;
}

/**
 * 行（リスト × ブックマーク）ごとに、届いた値と抜粋・章名の**どちらかが違う**ものだけを返す。
 * 同じ bookmarkId が複数回届いたら後勝ち。届いていない行は返さない。
 */
export function pickExcerptUpdates(
  rows: readonly ExcerptRow[],
  items: readonly ExcerptIncoming[]
): ExcerptRow[] {
  const byBookmark = new Map(items.map((i) => [i.bookmarkId, i]));
  const out: ExcerptRow[] = [];
  for (const row of rows) {
    const next = byBookmark.get(row.bookmarkId);
    if (!next) continue;
    if (row.excerpt === next.excerpt && row.chapterTitle === next.chapterTitle) continue;
    out.push({
      listId: row.listId,
      bookmarkId: row.bookmarkId,
      excerpt: next.excerpt,
      chapterTitle: next.chapterTitle
    });
  }
  return out;
}

// 記事本文の採録の参照が「今の束の選択で繋がるか」を、取り込みダイアログの表示用にまとめる純関数。
// 判定・文言は utils/collected/articleRefFate.ts。ここは「どの行に何を出すか」だけを決める。

import { COLLECTED_REF_KINDS } from '../../../../server/helpers/contentArticle/collectedRefs';
import {
  articleDroppedWarnings,
  articleRowNote,
  tallyArticleRefs,
  type ArticleRefRow,
  type ArticleRefTallies,
  type CollectedRef,
  type CollectedRefKind
} from '../../../utils/collected/articleRefFate';

export interface ArticleRowInfo {
  /** 行の注記（繋がります / 入れると、…）。無ければ null */
  note: string | null;
  /** 記事の参照が取り込まれない行（警告色の枠） */
  dropped: boolean;
}

export interface ArticleDropItem {
  kind: CollectedRefKind;
  setId: number;
  text: string;
}

export interface ArticleDropView {
  tallies: ArticleRefTallies;
  /** 行（setId）ごとの表示。記事本文を取り込まない・参照が無いときは空 */
  rowInfo: Record<number, ArticleRowInfo>;
  /** カード直下の警告（種類ごと）。記事本文を取り込まないときは空 */
  items: ArticleDropItem[];
  /** 記事本文を取り込まない（チェックを外している）ので、警告・印は出さず 1 行だけ出す */
  skipped: boolean;
}

export function buildArticleDropView(
  refs: readonly CollectedRef[],
  rows: readonly ArticleRefRow[],
  articleBodyChecked: boolean
): ArticleDropView {
  const tallies = tallyArticleRefs(refs, rows);
  const view: ArticleDropView = { tallies, rowInfo: {}, items: [], skipped: false };
  if (refs.length === 0) return view;
  if (!articleBodyChecked) return { ...view, skipped: true };
  for (const kind of COLLECTED_REF_KINDS) {
    const row = rows.find((r) => r.kind === kind);
    if (!row) continue;
    const tally = tallies[kind];
    const dropped = tally.off + tally.receiving + tally.imported > 0;
    const note = articleRowNote(kind, tally);
    if (note !== null || dropped) view.rowInfo[row.setId] = { note, dropped };
    if (!dropped) continue;
    // 1 種類につき理由は 1 つ。文言は種類ごとに作る（他の種類を 0 にした集計を渡す）
    const only = { ...tallyArticleRefs([], rows), [kind]: tally };
    for (const text of articleDroppedWarnings(only))
      view.items.push({ kind, setId: row.setId, text });
  }
  return view;
}

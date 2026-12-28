// 記事本文の採録の参照 `ta:<kind>/<n>` が、今の束の選択で取り込み後に繋がるかの判定（純関数）。
// サーバーの `resolveCollectedRef` が null を返さない ⇔ fate が main / variant、を一致表テストで固定している。
// 参照の解析は server 側（collectedRefs.ts）を import する（写さない）。

import {
  COLLECTED_REF_KINDS,
  listCollectedRefs,
  parseCollectedRef,
  type CollectedRef,
  type CollectedRefKind
} from '../../../server/helpers/contentArticle/collectedRefs';
import { COLLECTED_FILE_KIND_LABELS } from './collectedFileSetView';
import type { ResolvedFilesChoiceRow } from './collectedFilesChoice';

export { listCollectedRefs, parseCollectedRef };
export type { CollectedRef, CollectedRefKind };

/** 判定に使う行の項目（ResolvedFilesChoiceRow の一部） */
export type ArticleRefRow = Pick<
  ResolvedFilesChoiceRow,
  'kind' | 'fileCount' | 'checked' | 'isMain' | 'status' | 'setId' | 'variantNumber'
>;

export type DroppedReason = 'off' | 'receiving' | 'imported';

export type ArticleRefFate =
  | 'main'
  | 'variant'
  | { fate: 'dropped'; reason: DroppedReason; setId: number }
  | 'missing';

/** 参照が繋がる（本体 or 差分の束へ取り込まれる）か */
export function isConnectedFate(fate: ArticleRefFate): fate is 'main' | 'variant' {
  return fate === 'main' || fate === 'variant';
}

/** 束が無い・範囲外 → missing。受信中・取り込み済み → dropped、チェック OFF → dropped(off)。ほかは本体 / 差分 */
export function articleRefFate(ref: CollectedRef, rows: readonly ArticleRefRow[]): ArticleRefFate {
  const row = rows.find((r) => r.kind === ref.kind);
  if (!row || ref.position > row.fileCount) return 'missing';
  if (row.status === 'receiving') return { fate: 'dropped', reason: 'receiving', setId: row.setId };
  if (row.status === 'imported') return { fate: 'dropped', reason: 'imported', setId: row.setId };
  if (!row.checked) return { fate: 'dropped', reason: 'off', setId: row.setId };
  return row.isMain ? 'main' : 'variant';
}

export interface ArticleRefTally {
  main: number;
  variant: number;
  off: number;
  receiving: number;
  imported: number;
  missing: number;
}

export type ArticleRefTallies = Record<CollectedRefKind, ArticleRefTally>;

function emptyTally(): ArticleRefTally {
  return { main: 0, variant: 0, off: 0, receiving: 0, imported: 0, missing: 0 };
}

/** 種類ごとに fate 別の件数を数える。同じ参照が複数回出たら出た回数だけ数える（列挙の重複込みのまま） */
export function tallyArticleRefs(
  refs: readonly CollectedRef[],
  rows: readonly ArticleRefRow[]
): ArticleRefTallies {
  const tallies = Object.fromEntries(
    COLLECTED_REF_KINDS.map((kind) => [kind, emptyTally()])
  ) as ArticleRefTallies;
  for (const ref of refs) {
    const fate = articleRefFate(ref, rows);
    const tally = tallies[ref.kind];
    if (typeof fate === 'string') tally[fate] += 1;
    else tally[fate.reason] += 1;
  }
  return tallies;
}

/** 繋がる件数（本体 + 差分） */
export function connectedCount(tally: ArticleRefTally): number {
  return tally.main + tally.variant;
}

const DROPPED_REASON_TEXT: Record<DroppedReason, (label: string) => string> = {
  off: (label) => `${label}の束が OFF`,
  receiving: (label) => `${label}の束は受信中`,
  imported: (label) => `${label}の束は取り込み済み`
};

const DROPPED_REASONS: readonly DroppedReason[] = ['off', 'receiving', 'imported'];

/** 記事本文カードの警告。繋がらない参照がある種類ごとに 1 行。例:「うち画像 8 件は取り込まれません（画像の束が OFF）」 */
export function articleDroppedWarnings(tallies: ArticleRefTallies): string[] {
  const lines: string[] = [];
  for (const kind of COLLECTED_REF_KINDS) {
    const { label } = COLLECTED_FILE_KIND_LABELS[kind];
    for (const reason of DROPPED_REASONS) {
      const count = tallies[kind][reason];
      if (count === 0) continue;
      lines.push(
        `うち${label} ${count} 件は取り込まれません（${DROPPED_REASON_TEXT[reason](label)}）`
      );
    }
  }
  return lines;
}

/**
 * 束の行の注記。ON の行（本体・差分とも）は「記事の画像 8 件が繋がります」、
 * OFF の行は「入れると、記事の画像 8 件が繋がります」。参照が無い・受信中・取り込み済みの行は null
 */
export function articleRowNote(kind: CollectedRefKind, tally: ArticleRefTally): string | null {
  const { label } = COLLECTED_FILE_KIND_LABELS[kind];
  const connected = connectedCount(tally);
  if (connected > 0) return `記事の${label} ${connected} 件が繋がります`;
  if (tally.off > 0) return `入れると、記事の${label} ${tally.off} 件が繋がります`;
  return null;
}

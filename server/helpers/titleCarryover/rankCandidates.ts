import { prepareQuery, similarityTo } from './titleSimilarity';

/** 候補として採用する類似度の下限 */
export const SIMILARITY_THRESHOLD = 0.6;
/** 返す件数の既定値 */
export const DEFAULT_LIMIT = 3;
/** 返す件数の上限 */
export const MAX_LIMIT = 5;

/** ランキング対象の1行（幹は呼び出し側で `buildTitleStem` 済みのものを渡す） */
export interface RankableRow {
  id: number;
  stem: string;
  createdAt: Date;
}

/** ランキング結果の1行 */
export interface RankedRow {
  id: number;
  score: number;
}

/** 並べ替えの作業用（createdAt は同点時の tie-break にだけ使う） */
interface ScoredRow extends RankedRow {
  createdAt: Date;
}

/** score 降順 → createdAt 降順（新しい方が先） → id 降順 */
function compareScoredRows(a: ScoredRow, b: ScoredRow): number {
  if (a.score !== b.score) return b.score - a.score;
  const createdDiff = b.createdAt.getTime() - a.createdAt.getTime();
  return createdDiff !== 0 ? createdDiff : b.id - a.id;
}

/** 返却件数を 1..MAX_LIMIT に収める */
function clampLimit(limit: number): number {
  return Math.min(Math.max(limit, 1), MAX_LIMIT);
}

/**
 * クエリの幹に近い候補を上位から返す。
 *
 * - `SIMILARITY_THRESHOLD` 未満は除外
 * - 並び順は score 降順 → createdAt 降順（新しい方が先）→ id 降順
 * - `limit` は 1..`MAX_LIMIT` にクランプ（既定 `DEFAULT_LIMIT`）。並べ替えた後に適用する
 */
export function rankCandidates(
  queryStem: string,
  rows: readonly RankableRow[],
  limit: number = DEFAULT_LIMIT
): RankedRow[] {
  // 空の幹は誰とも一致させない（候補を1件も走査しない）
  if (queryStem === '') return [];
  const query = prepareQuery(queryStem);
  const scored: ScoredRow[] = rows
    .map((row) => ({ id: row.id, score: similarityTo(query, row.stem), createdAt: row.createdAt }))
    .filter((row) => row.score >= SIMILARITY_THRESHOLD);
  // 並べ替えてから切り落とす（先に切ると上位が落ちる）
  scored.sort(compareScoredRows);
  return scored.slice(0, clampLimit(limit)).map(({ id, score }) => ({ id, score }));
}

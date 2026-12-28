/**
 * サイトと結んだ現行プランに tier（小さいほど上位）を振る純関数。
 * 月額の高い順 → 一覧での位置（position）→ platformId → 行 id で 1, 2, 3…。
 * 同額・同位置でも並びが揺れないよう、最後は行 id で決める。通貨は見ない（サイト内の並びを写すだけ）。
 */
export interface RankEntry {
  rowId: number;
  fee: number;
  position: number;
  platformId: number;
}

/** 返す Map は rowId → tier */
export function rankPlanTiers(entries: readonly RankEntry[]): Map<number, number> {
  const sorted = [...entries].sort(
    (a, b) =>
      b.fee - a.fee || a.position - b.position || a.platformId - b.platformId || a.rowId - b.rowId
  );
  return new Map(sorted.map((entry, i) => [entry.rowId, i + 1]));
}

export interface ScoreRange {
  min: number | null;
  max: number | null;
}

/**
 * スコア範囲のクリック遷移。
 * 範囲なし → 1 点 → 1 点目と別の値で範囲に広がる / 同じ値で解除。
 * 幅のある範囲・片端だけ・壊れた値（min > max）は、押した値の 1 点から選び直す。
 */
export function nextScoreRange(current: ScoreRange, v: number): ScoreRange {
  const { min, max } = current;
  if (min == null && max == null) return { min: v, max: v };
  if (min != null && max != null && min === max) {
    if (v === min) return { min: null, max: null };
    return v < min ? { min: v, max: min } : { min, max: v };
  }
  return { min: v, max: v };
}

/** 範囲内か。null の端は 0 / 5 として扱う。両方 null は false */
export function isScoreInRange(range: ScoreRange, v: number): boolean {
  if (range.min == null && range.max == null) return false;
  return v >= (range.min ?? 0) && v <= (range.max ?? 5);
}

export function formatScoreRange(range: ScoreRange): string | null {
  const { min, max } = range;
  if (min == null && max == null) return null;
  if (min != null && max != null) return min === max ? `${min}` : `${min} 〜 ${max}`;
  return min != null ? `${min} 以上` : `${max} 以下`;
}

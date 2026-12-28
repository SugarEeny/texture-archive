/**
 * 滞在時間バケットの定義と、閾値を当てて「読んだ / 流し見た」に畳む純粋関数。
 *
 * ViewSession は消費量（ページ数・文字数）を**滞在時間バケット別**に保存する。生の滞在ミリ秒を
 * 捨ててバケットに丸めることで1セッション1行に収まり、かつ「何秒以上を読んだと見なすか」の閾値を
 * 後から変えても過去のデータに遡って効く（バケット境界の粒度で）。
 *
 * 境界は**全種別で共通**。種別ごとに変えると集計時に足し合わせられなくなるため、
 * 可変にするのは閾値（どのバケット以上を読了と見なすか）の側だけにしている。
 */

/** バケットの下限（ミリ秒）。index が上がるほど長時間 */
export const DWELL_BUCKET_LOWER_MS = [0, 1_000, 3_000, 10_000, 30_000] as const;

export const DWELL_BUCKET_COUNT = DWELL_BUCKET_LOWER_MS.length;

/** [<1s, 1-3s, 3-10s, 10-30s, 30s+] の消費量。単位は ViewSession.unitKind が決める */
export type DwellBuckets = [number, number, number, number, number];

export function emptyDwellBuckets(): DwellBuckets {
  return [0, 0, 0, 0, 0];
}

/** 滞在ミリ秒をバケット index (0〜4) に落とす。負値・NaN は 0 に倒す */
export function dwellBucketIndex(dwellMs: number): number {
  if (!Number.isFinite(dwellMs) || dwellMs <= 0) return 0;
  for (let i = DWELL_BUCKET_COUNT - 1; i >= 0; i--) {
    if (dwellMs >= DWELL_BUCKET_LOWER_MS[i]) return i;
  }
  return 0;
}

/**
 * 種別ごとの既定の読了閾値（このバケット index 以上を「読んだ」と見なす）。
 * 設定で上書きできる。novel が高いのは1ページの文字数が多く、漫画の1枚より滞在が長いのが普通のため。
 */
export const DEFAULT_READ_THRESHOLD_INDEX: Readonly<Record<string, number>> = {
  manga: 1,
  cg: 1,
  image: 1,
  novel: 2
};

/** 未知の種別に当てる既定値 */
export const FALLBACK_READ_THRESHOLD_INDEX = 1;

export function readThresholdIndexFor(
  contentTypeId: string,
  overrides?: Readonly<Record<string, number>>
): number {
  const v = overrides?.[contentTypeId] ?? DEFAULT_READ_THRESHOLD_INDEX[contentTypeId];
  if (v === undefined) return FALLBACK_READ_THRESHOLD_INDEX;
  // 設定値が壊れていても集計を止めない（範囲外は既定へ倒す）
  if (!Number.isInteger(v) || v < 0 || v >= DWELL_BUCKET_COUNT) {
    return FALLBACK_READ_THRESHOLD_INDEX;
  }
  return v;
}

export interface DwellSplit {
  /** 閾値以上の滞在で消費した量（＝読んだ） */
  read: number;
  /** 閾値未満の滞在で通り過ぎた量（＝流し見・高速スクロール） */
  skimmed: number;
}

/** 閾値を当てて読了 / 流し見に畳む */
export function splitByThreshold(buckets: DwellBuckets, thresholdIndex: number): DwellSplit {
  let read = 0;
  let skimmed = 0;
  for (let i = 0; i < DWELL_BUCKET_COUNT; i++) {
    if (i >= thresholdIndex) read += buckets[i];
    else skimmed += buckets[i];
  }
  return { read, skimmed };
}

/** 2つのバケット列を足す（セッションをまたいだ集計用） */
export function addDwellBuckets(a: DwellBuckets, b: DwellBuckets): DwellBuckets {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3], a[4] + b[4]];
}

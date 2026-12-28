/**
 * 全体に対する割合（0〜100）。
 * 走査直後で合計が 0 のときにバー幅が NaN にならないようガードする。
 */
export function toPercent(bytes: number, total: number): number {
  if (!Number.isFinite(bytes) || !Number.isFinite(total) || total <= 0) return 0;
  const percent = (bytes / total) * 100;
  if (percent < 0) return 0;
  return percent > 100 ? 100 : percent;
}

/** 内訳行に添える割合の表示。1% 未満の差は読み取れないので整数に丸める */
export function formatPercent(bytes: number, total: number): string {
  return `${Math.round(toPercent(bytes, total))}%`;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * 最終スキャン時刻の相対表記。
 * 走査は手動更新のため、鮮度をユーザーが判断できるようにする。
 */
export function formatScannedAt(scannedAt: string | null, now: number = Date.now()): string {
  if (!scannedAt) return '';
  const time = new Date(scannedAt).getTime();
  if (!Number.isFinite(time)) return '';

  const elapsed = now - time;
  if (elapsed < MINUTE_MS) return 'たった今';
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)}分前`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)}時間前`;
  return new Date(time).toLocaleString('ja-JP');
}

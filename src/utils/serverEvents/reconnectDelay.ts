const BASE_MS = 2000;
const MAX_MS = 60000;

/** 自前再接続の待ち時間（ms）。attempt は 0 始まりで 2s → 4s → 8s … 上限 60s */
export function reconnectDelay(attempt: number): number {
  const n = Math.max(0, Math.floor(attempt));
  return Math.min(MAX_MS, BASE_MS * 2 ** Math.min(n, 10));
}

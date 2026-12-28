import { PEAKS_WINDOW_MAX_BUCKETS, PEAKS_WINDOW_MAX_SEC } from '../../../../src/types/waveform';

export interface PeaksWindowQuery {
  startSec: number;
  durationSec: number;
  n: number;
}

/** 秒の小数を厳密に読む（'1abc' / 'Infinity' / 負数は拒否） */
function parseSec(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^\d+(\.\d+)?$/.test(raw)) return null;
  const v = Number(raw);
  return Number.isFinite(v) ? v : null;
}

/** GET /peaks/window のクエリ検証。違反は null（呼び出し側が 400 にする） */
export function parseWindowQuery(q: {
  start?: unknown;
  end?: unknown;
  n?: unknown;
}): PeaksWindowQuery | null {
  const start = parseSec(q.start);
  const end = parseSec(q.end);
  if (start === null || end === null || end <= start) return null;
  if (end - start > PEAKS_WINDOW_MAX_SEC) return null;
  if (typeof q.n !== 'string' || !/^[1-9]\d*$/.test(q.n)) return null;
  const n = Number(q.n);
  if (n > PEAKS_WINDOW_MAX_BUCKETS) return null;
  return { startSec: start, durationSec: end - start, n };
}

/**
 * MSE 区間ループの流し込み計画（純粋関数）。
 * 同じ区間の断片 MP4 を timestampOffset = k * periodSec で追記し続けるとき、
 * 「次に何を追記するか / 何を消すか / いつ再生してよいか」を値だけで決める。
 *
 * 罠: buffered は音声と映像の共通部分なので断片の境目より数 ms 手前で切れることがある。
 * 範囲の end から次の断片を決めると同じ断片を追記し続けるため、次は必ず「直前に追記した位置」
 * から進め、buffered は「シーク・退避で飛んだこと」の検出にだけ使う。
 */
import { iterationAt } from './loopTimeline';

export type LoopPart = { startSec: number };
export type AppendedPosition = { iteration: number; partIndex: number };
export type TimeRange = { start: number; end: number };
export type RemoveRange = { startSec: number; endSec: number };

export type PlanConfig = {
  /** 再生位置からこの秒数先まで追記済みなら今は追記しない */
  lookaheadSec: number;
  /** 再生位置よりこの秒数以上古いバッファがあれば消す */
  keepBehindSec: number;
};

export const DEFAULT_PLAN_CONFIG: PlanConfig = { lookaheadSec: 3, keepBehindSec: 2 };

/** 再生位置が範囲の外でも飛んだとみなさない許容、および連続とみなす隙間 */
const GAP_TOLERANCE_SEC = 0.1;
/** 消すときに再生位置の手前へ残す量 */
const TRIM_MARGIN_SEC = 1;
/** 復帰時に再生位置から連続して必要な量 */
const RESUME_MIN_AHEAD_SEC = 1.5;
/** 容量超過でやり直す最大回数 */
const MAX_QUOTA_RETRIES = 3;

export type AppendInput = {
  parts: LoopPart[];
  periodSec: number;
  /** 直前に追記した位置。無ければ null */
  last: AppendedPosition | null;
  mediaNow: number;
  buffered: TimeRange[];
};

export type AppendPlan =
  | { kind: 'idle' }
  | {
      kind: 'append';
      iteration: number;
      partIndex: number;
      /** = iteration * periodSec */
      timestampOffsetSec: number;
      /** 直前の追記と timestampOffset が変わる（付け直しが要る） */
      offsetChanged: boolean;
      /** シーク・退避を検出して付け直す */
      resync?: true;
    };

/** 断片の終わり（media 時刻）。周回の開始は掛け算で出す */
function partEndMedia(p: AppendedPosition, parts: LoopPart[], periodSec: number): number {
  const end = p.partIndex + 1 < parts.length ? parts[p.partIndex + 1].startSec : periodSec;
  return p.iteration * periodSec + end;
}

function inBuffered(buffered: TimeRange[], t: number): boolean {
  return buffered.some((r) => t >= r.start - GAP_TOLERANCE_SEC && t <= r.end + GAP_TOLERANCE_SEC);
}

/** 再生位置を含む周回・断片 */
function positionAt(mediaNow: number, parts: LoopPart[], periodSec: number): AppendedPosition {
  const iteration = iterationAt(mediaNow, { startSec: 0, endSec: periodSec, periodSec });
  const rem = mediaNow - iteration * periodSec;
  let partIndex = 0;
  parts.forEach((p, i) => {
    if (p.startSec <= rem) partIndex = i;
  });
  return { iteration, partIndex };
}

function toAppend(pos: AppendedPosition, periodSec: number, changed: boolean, resync?: true) {
  const plan: AppendPlan = {
    kind: 'append',
    iteration: pos.iteration,
    partIndex: pos.partIndex,
    timestampOffsetSec: pos.iteration * periodSec,
    offsetChanged: changed,
    ...(resync ? { resync } : {})
  };
  return plan;
}

/** 次に追記するもの。飛んだ（シーク・退避）なら再生位置から付け直す */
export function planAppend(input: AppendInput, config: Partial<PlanConfig> = {}): AppendPlan {
  const { parts, periodSec, last, mediaNow, buffered } = input;
  const { lookaheadSec } = { ...DEFAULT_PLAN_CONFIG, ...config };
  if (!last) return toAppend(positionAt(mediaNow, parts, periodSec), periodSec, true);
  const lastEnd = partEndMedia(last, parts, periodSec);
  if (lastEnd < mediaNow || !inBuffered(buffered, mediaNow)) {
    return toAppend(positionAt(mediaNow, parts, periodSec), periodSec, true, true);
  }
  if (lastEnd >= mediaNow + lookaheadSec) return { kind: 'idle' };
  const wrap = last.partIndex + 1 >= parts.length;
  const next = wrap
    ? { iteration: last.iteration + 1, partIndex: 0 }
    : { iteration: last.iteration, partIndex: last.partIndex + 1 };
  return toAppend(next, periodSec, wrap);
}

/** 古いバッファを消す範囲。消すものが無ければ null */
export function planTrim(
  buffered: TimeRange[],
  mediaNow: number,
  config: Partial<PlanConfig> = {}
): RemoveRange | null {
  const { keepBehindSec } = { ...DEFAULT_PLAN_CONFIG, ...config };
  const endSec = mediaNow - TRIM_MARGIN_SEC;
  if (buffered.length === 0 || buffered[0].start >= mediaNow - keepBehindSec) return null;
  return endSec > buffered[0].start ? { startSec: 0, endSec } : null;
}

export type QuotaPlan = { kind: 'retry'; remove: RemoveRange } | { kind: 'fail' };

/** QuotaExceededError の count 回目（1 始まり、同じ追記で）への対処 */
export function planQuotaRetry(count: number, mediaNow: number): QuotaPlan {
  const endSec = mediaNow - TRIM_MARGIN_SEC;
  if (count > MAX_QUOTA_RETRIES || endSec <= 0) return { kind: 'fail' };
  return { kind: 'retry', remove: { startSec: 0, endSec } };
}

/** 再生位置から連続して buffered にある量（秒）。小さな隙間はつなぐ */
export function continuousBufferedAhead(buffered: TimeRange[], mediaNow: number): number {
  let end = mediaNow;
  let hit = false;
  for (const r of buffered) {
    if (r.end < end || r.start > end + GAP_TOLERANCE_SEC) continue;
    if (r.start <= end + GAP_TOLERANCE_SEC) hit = true;
    end = Math.max(end, r.end);
  }
  return hit ? end - mediaNow : 0;
}

/** 前面復帰時、先読みが足りれば再生してよい */
export function shouldResumePlayback(buffered: TimeRange[], mediaNow: number) {
  const aheadSec = continuousBufferedAhead(buffered, mediaNow);
  return { ready: aheadSec >= RESUME_MIN_AHEAD_SEC, aheadSec };
}

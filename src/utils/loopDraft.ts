/** 区間の下書き（A/B の調整中の値）に関する純粋関数。 */
import { MIN_LOOP_SEC } from './loopRange';

/** 秒を 00:01:23.456 形式（時:分:秒.ミリ秒。1 時間未満も時を付ける）にする */
export function formatPreciseTime(sec: number): string {
  const total = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor(total / 60_000) % 60;
  const s = Math.floor(total / 1000) % 60;
  const ms = total % 1000;
  const p = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${p(h)}:${p(m)}:${p(s)}.${p(ms, 3)}`;
}

export interface LoopDraft {
  a: number;
  b: number;
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * 下書きの片端を t へ動かす。[0, duration] に収め、A と B の間隔を MIN_LOOP_SEC 以上に保つ
 * （動かす端のほうが止まる。もう一方は動かさないので入れ替わらない）。
 */
export function setDraftEdge(
  draft: LoopDraft,
  edge: 'a' | 'b',
  t: number,
  duration: number
): LoopDraft {
  if (edge === 'a') {
    const hi = Math.max(0, Math.min(duration, draft.b - MIN_LOOP_SEC));
    return { a: round3(Math.min(Math.max(t, 0), hi)), b: draft.b };
  }
  const lo = Math.min(duration, draft.a + MIN_LOOP_SEC);
  return { a: draft.a, b: round3(Math.max(Math.min(t, duration), lo)) };
}

/** 秒 t が何コマ目か（コマ境界の浮動小数誤差を 0.5ms 許容して切り捨て） */
export function frameAt(t: number, fps: number): number {
  return Math.floor((t + 0.0005) * fps);
}

/** t を含むコマの先頭時刻（ms 精度）へ吸着する */
export function snapToFrame(t: number, fps: number): number {
  return Math.round((frameAt(t, fps) / fps) * 1000) / 1000;
}

/** t の直前のコマ（t がコマ境界ちょうどなら 1 つ前）の番号 */
export function frameBefore(t: number, fps: number): number {
  return Math.ceil((t - 0.0005) * fps) - 1;
}

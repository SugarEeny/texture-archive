/**
 * 動画・音声ビューアーの A-B 区間リピート（区間リピート再生）を扱う純粋関数群。
 * A/B 点の打刻・保存済み範囲しおりからの復元・端の微調整・「B を越えた瞬間」の判定・
 * ラベル生成を持つ。React や DOM には依存しない（フック側 `useLoopRange` が状態を保持し、
 * 再生位置の監視や巻き戻しの実行はそちら側の責務）。
 */

/** 区間リピートの状態。off = 無効 / armed = A だけ打った / looping = A-B 確定 */
export type LoopPhase = 'off' | 'armed' | 'looping';

export interface LoopRange {
  phase: LoopPhase;
  /** 秒。armed / looping では非 null */
  a: number | null;
  /** 秒。looping では非 null */
  b: number | null;
  /** 巻き戻した回数 */
  count: number;
}

export const LOOP_OFF: LoopRange = { phase: 'off', a: null, b: null, count: 0 };

/** これ未満の A-B 間隔は「壊れた/誤操作」とみなす下限（秒） */
export const MIN_LOOP_SEC = 0.2;

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/** duration が有効（有限かつ正）なときだけ [0, duration] にクランプする */
function clampToDuration(v: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return v;
  return Math.max(0, Math.min(duration, v));
}

/**
 * A-B ボタンを押したときの遷移。off →(A)→ armed →(B)→ looping →(押す)→ off。
 * duration が 0/NaN/Infinity のとき（メタデータ未取得）は t をそのまま使い、上限クランプはしない。
 */
export function markLoopPoint(cur: LoopRange, t: number, duration: number): LoopRange {
  if (cur.phase === 'off') {
    return { phase: 'armed', a: clampToDuration(t, duration), b: null, count: 0 };
  }

  if (cur.phase === 'armed') {
    if (cur.a == null) return cur; // 不正な状態(A未設定のarmed)は変更しない
    const point = clampToDuration(t, duration);
    // 差を丸めてから比較する（浮動小数誤差で 10+0.2-10 が 0.2 未満に化けるのを防ぐ）
    if (round3(Math.abs(point - cur.a)) < MIN_LOOP_SEC) {
      // 0 長ループで無限に巻き戻るのを防ぐため、近すぎる点は無視して armed のまま
      return cur;
    }
    const a = Math.min(cur.a, point);
    const b = Math.max(cur.a, point);
    return { phase: 'looping', a, b, count: 0 };
  }

  // looping で押すと解除
  return LOOP_OFF;
}

/**
 * 保存済みの範囲しおりからループを張る（ms 受け取り、秒で返す）。
 * duration が有効なら、ファイルの再エンコード等でしおりが尺を越えていても duration にクランプする。
 * クランプ後の差が MIN_LOOP_SEC 未満（壊れたしおり）なら LOOP_OFF を返す。
 */
export function loopFromBookmark(startMs: number, endMs: number, duration: number): LoopRange {
  const a = clampToDuration(startMs / 1000, duration);
  const b = clampToDuration(endMs / 1000, duration);
  if (round3(b - a) < MIN_LOOP_SEC) return LOOP_OFF;
  return { phase: 'looping', a, b, count: 0 };
}

/**
 * A / B を 1 段ずらす。dir は -1 | 1、step は秒（動画は 1 コマ、音声は 0.1 等を渡す）。
 * looping 以外では何もしない（同一参照を返す）。count は維持し、結果は小数第3位で丸める。
 */
export function nudgeLoopEdge(
  cur: LoopRange,
  edge: 'a' | 'b',
  dir: -1 | 1,
  step: number,
  duration: number
): LoopRange {
  if (cur.phase !== 'looping' || cur.a == null || cur.b == null) return cur;
  const safeStep = !Number.isFinite(step) || step <= 0 ? 0.1 : step;

  if (edge === 'a') {
    const raw = cur.a + dir * safeStep;
    const clamped = Math.min(Math.max(raw, 0), cur.b - MIN_LOOP_SEC);
    return { ...cur, a: round3(clamped) };
  }

  const raw = cur.b + dir * safeStep;
  const upper = Number.isFinite(duration) && duration > 0 ? duration : Infinity;
  const clamped = Math.min(Math.max(raw, cur.a + MIN_LOOP_SEC), upper);
  return { ...cur, b: round3(clamped) };
}

/**
 * B を「越えた瞬間」か。prev < b && cur >= b。
 * 「越えた後の継続サンプル」や「B より後ろへ明示シークした場合」（どちらも prev >= b）は
 * false になる — ここを単純な `cur >= b` にすると、B の後ろへ飛んだ瞬間に引き戻されて
 * ループから脱出できなくなる。b が null/NaN（B 未確定）なら常に false。
 */
export function crossedLoopEnd(prev: number, cur: number, b: number | null): boolean {
  if (b == null || Number.isNaN(b)) return false;
  return prev < b && cur >= b;
}

/** 秒を mm:ss.s（例 "0:24.7"）に整形する。1 時間以上は h:mm:ss.s。切り捨てで四捨五入しない */
export function formatLoopTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.0';
  const totalDeci = Math.floor(sec * 10);
  const deci = totalDeci % 10;
  const totalSec = Math.floor(totalDeci / 10);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  const ss = String(s).padStart(2, '0');
  const body = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  return `${body}.${deci}`;
}

/** 「長さ 0:24.7 · 12 回」。count が 0 なら「長さ 0:24.7」。looping 以外は空文字 */
export function loopLengthLabel(range: LoopRange): string {
  if (range.phase !== 'looping' || range.a == null || range.b == null) return '';
  const length = formatLoopTime(range.b - range.a);
  if (range.count === 0) return `長さ ${length}`;
  return `長さ ${length} · ${range.count} 回`;
}

/** 波形の表示範囲 { startSec, spanSec } に対する純粋関数群（ズーム・パン・座標変換）。 */

export interface WaveformView {
  startSec: number;
  spanSec: number;
}

/** 表示幅の既定の下限（秒） */
export const MIN_SPAN_SEC = 0.1;

/** 幅を [最小, duration] に、開始を [0, duration - span] に収める */
export function clampView(
  view: WaveformView,
  duration: number,
  minSpan = MIN_SPAN_SEC
): WaveformView {
  if (!(duration > 0)) return { startSec: 0, spanSec: Math.max(view.spanSec, minSpan) };
  const spanSec = Math.min(duration, Math.max(view.spanSec, Math.min(minSpan, duration)));
  const startSec = Math.min(Math.max(view.startSec, 0), duration - spanSec);
  return { startSec, spanSec };
}

/** factor 倍に拡大（>1）/ 縮小（<1）。anchorSec の画面上の位置は変えない */
export function zoomAt(
  view: WaveformView,
  factor: number,
  anchorSec: number,
  duration: number
): WaveformView {
  const clamped = clampView({ startSec: view.startSec, spanSec: view.spanSec / factor }, duration);
  const ratio = view.spanSec > 0 ? (anchorSec - view.startSec) / view.spanSec : 0;
  return clampView(
    { startSec: anchorSec - ratio * clamped.spanSec, spanSec: clamped.spanSec },
    duration
  );
}

export function pan(view: WaveformView, deltaSec: number, duration: number): WaveformView {
  return clampView({ ...view, startSec: view.startSec + deltaSec }, duration);
}

/** 区間 a〜b が、両側に margin（区間長に対する比）の余白つきで収まる範囲 */
export function fitRange(a: number, b: number, duration: number, margin = 0.15): WaveformView {
  const lo = Math.min(a, b);
  const len = Math.abs(b - a);
  const span = len * (1 + 2 * margin);
  return clampView({ startSec: lo + len / 2 - span / 2, spanSec: span }, duration);
}

export function fitAll(duration: number): WaveformView {
  return { startSec: 0, spanSec: duration };
}

export function timeToX(t: number, view: WaveformView, width: number): number {
  return ((t - view.startSec) / view.spanSec) * width;
}

export function xToTime(x: number, view: WaveformView, width: number): number {
  return view.startSec + (x / width) * view.spanSec;
}

/** ズームスライダー（0 = 全体 / 1 = 最大拡大。対数）→ 表示幅（秒） */
export function sliderToSpan(slider: number, duration: number, minSpan = MIN_SPAN_SEC): number {
  const min = Math.min(minSpan, duration);
  const s = Math.min(1, Math.max(0, slider));
  return duration * Math.pow(min / duration, s);
}

/** sliderToSpan の逆 */
export function spanToSlider(span: number, duration: number, minSpan = MIN_SPAN_SEC): number {
  const min = Math.min(minSpan, duration);
  if (!(duration > 0) || min >= duration) return 0;
  const s = Math.log(duration / span) / Math.log(duration / min);
  return Math.min(1, Math.max(0, s));
}

/** 全体に対する倍率 */
export function zoomFactor(view: WaveformView, duration: number): number {
  return duration / view.spanSec;
}

/** 倍率の表示。×1.5 / ×32 / ×1.2万（1 万以上は万表記）。小数は 1 桁まで */
export function formatZoom(factor: number): string {
  const trim = (n: number) => String(Math.round(n * 10) / 10);
  if (factor >= 10000) return `×${trim(factor / 10000)}万`;
  return `×${trim(factor)}`;
}

/** 時刻 t が表示範囲の外なら、どちら側の端にチップを出すか */
export function edgeChipSide(t: number, view: WaveformView): 'left' | 'right' | 'visible' {
  if (t < view.startSec) return 'left';
  if (t > view.startSec + view.spanSec) return 'right';
  return 'visible';
}

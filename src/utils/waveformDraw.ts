/**
 * 波形（画素列ごとの [min, max]）を canvas 2D に描く関数。ctx と色を受け取るだけで DOM には触れない。
 * 列は columnsFor() の出力（-1..1 の Float32Array [min,max]×列数）。色は呼び出し側から文字列で受ける。
 */

export interface WaveformColors {
  /** 地 */
  background: string;
  /** 区間外の波形 */
  wave: string;
  /** 区間内の波形と区間内の薄い面・マーカー線（--primary） */
  accent: string;
}

/** 区間内の背景に敷く accent の不透明度 */
const RANGE_FILL_ALPHA = 0.12;

/** canvas の最小限の 2D 描画面（テストで偽物を渡せるようにする） */
export type WaveformCtx = Pick<
  CanvasRenderingContext2D,
  'setTransform' | 'clearRect' | 'fillRect' | 'fillStyle' | 'globalAlpha'
>;

export interface DrawWaveformOptions {
  /** CSS px の幅・高さ */
  width: number;
  height: number;
  dpr: number;
  columns: Float32Array;
  colors: WaveformColors;
  /** 区間 [a, b] の x 範囲（CSS px。画面外にはみ出してよい）。無ければ全部区間外 */
  rangeX?: { x0: number; x1: number } | null;
  /** 縦線を引く x（A の位置など。CSS px） */
  markerXs?: number[];
}

/** 描画先を 1 回の呼び出しで描き切る（前の内容は消す） */
export function drawWaveform(ctx: WaveformCtx, opts: DrawWaveformOptions): void {
  const { width, height, dpr, columns, colors, rangeX, markerXs } = opts;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.globalAlpha = 1;
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, width, height);

  const rx0 = rangeX ? Math.max(0, Math.min(rangeX.x0, rangeX.x1)) : 0;
  const rx1 = rangeX ? Math.min(width, Math.max(rangeX.x0, rangeX.x1)) : 0;
  const hasRange = !!rangeX && rx1 > rx0;
  if (hasRange) {
    ctx.globalAlpha = RANGE_FILL_ALPHA;
    ctx.fillStyle = colors.accent;
    ctx.fillRect(rx0, 0, rx1 - rx0, height);
    ctx.globalAlpha = 1;
  }

  const cols = Math.floor(columns.length / 2);
  if (cols > 0) {
    const mid = height / 2;
    const half = height / 2;
    const step = width / cols;
    for (let c = 0; c < cols; c++) {
      const x = c * step;
      const top = mid - columns[c * 2 + 1] * half;
      const bottom = mid - columns[c * 2] * half;
      const h = Math.max(1, bottom - top);
      const inRange = hasRange && x + step > rx0 && x < rx1;
      ctx.fillStyle = inRange ? colors.accent : colors.wave;
      ctx.fillRect(x, (top + bottom) / 2 - h / 2, Math.max(step, 1), h);
    }
  }

  if (markerXs) {
    ctx.fillStyle = colors.accent;
    for (const mx of markerXs) {
      if (mx >= 0 && mx <= width) ctx.fillRect(Math.round(mx), 0, 1, height);
    }
  }
}

/** 波形の時間目盛り。表示幅と画素幅から nice な刻み（1/2/5 系）を選び、時刻とラベルを返す。 */
import type { WaveformView } from './waveformView';

export interface RulerTick {
  /** 秒 */
  t: number;
  label: string;
}

/** 候補の刻み（ms）。1ms〜1h */
const STEPS_MS = [
  1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000,
  300_000, 600_000, 900_000, 1_800_000, 3_600_000
];

/** ラベル間隔が minLabelPx 以上になる最小の刻み（ms） */
export function pickRulerStepMs(spanSec: number, widthPx: number, minLabelPx: number): number {
  const msPerPx = (spanSec * 1000) / Math.max(1, widthPx);
  return STEPS_MS.find((s) => s / msPerPx >= minLabelPx) ?? STEPS_MS[STEPS_MS.length - 1];
}

function pad(n: number, len: number): string {
  return String(n).padStart(len, '0');
}

/** 刻みに応じた桁で整形。1 時間以上は h:mm:ss、刻みが 1 秒未満なら小数部を付ける */
export function formatRulerLabel(ms: number, stepMs: number): string {
  const total = Math.round(ms);
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor(total / 60_000) % 60;
  const s = Math.floor(total / 1000) % 60;
  const frac = total % 1000;
  let base = h > 0 ? `${h}:${pad(m, 2)}:${pad(s, 2)}` : `${m}:${pad(s, 2)}`;
  if (stepMs < 1000) {
    const digits = stepMs >= 100 ? 1 : stepMs >= 10 ? 2 : 3;
    base += `.${pad(frac, 3).slice(0, digits)}`;
  }
  return base;
}

/** 表示範囲内の目盛り（時刻とラベル）。端数誤差を避けるため整数 ms で計算する */
export function rulerTicks(view: WaveformView, widthPx: number, minLabelPx: number): RulerTick[] {
  const stepMs = pickRulerStepMs(view.spanSec, widthPx, minLabelPx);
  const startMs = view.startSec * 1000;
  const endMs = (view.startSec + view.spanSec) * 1000;
  const ticks: RulerTick[] = [];
  for (let k = Math.max(0, Math.ceil(startMs / stepMs - 1e-9)); k * stepMs <= endMs + 1e-6; k++) {
    const ms = k * stepMs;
    ticks.push({ t: ms / 1000, label: formatRulerLabel(ms, stepMs) });
  }
  return ticks;
}

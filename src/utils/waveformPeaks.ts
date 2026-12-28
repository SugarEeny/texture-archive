/**
 * 波形 peaks（.peaks バイナリ）の復号・縮小段・画素列への変換。純粋関数のみ。
 * 形式は src/types/waveform.ts（サーバーと共有）。
 */
import {
  PEAKS_FORMAT_VERSION,
  PEAKS_HEADER_BYTES,
  PEAKS_MAGIC,
  type WaveformPeaks
} from '../types/waveform';

/** 縮小段 1 つあたりの粗くする倍率 */
const LEVEL_FACTOR = 4;
/** 縮小をやめる区間数（数百程度） */
const COARSEST_MAX_COUNT = 400;

/** 表示範囲（秒） */
export interface PeaksView {
  startSec: number;
  spanSec: number;
}

/** .peaks を復号する。不正（短い・magic / version 違い・本体不足）は Error */
export function decodePeaks(buf: ArrayBuffer): WaveformPeaks {
  if (buf.byteLength < PEAKS_HEADER_BYTES) throw new Error('peaks: ヘッダが短すぎます');
  const dv = new DataView(buf);
  let magic = '';
  for (let i = 0; i < 4; i++) magic += String.fromCharCode(dv.getUint8(i));
  if (magic !== PEAKS_MAGIC) throw new Error('peaks: magic が不正です');
  if (dv.getUint16(4, true) !== PEAKS_FORMAT_VERSION) throw new Error('peaks: 未対応の version');
  const bucketMicros = dv.getUint32(8, true);
  const count = dv.getUint32(12, true);
  if (bucketMicros === 0) throw new Error('peaks: bucketMicros が 0 です');
  if (buf.byteLength < PEAKS_HEADER_BYTES + count * 2) throw new Error('peaks: 本体が不足');
  return {
    startSec: 0,
    bucketSec: bucketMicros / 1_000_000,
    data: new Int8Array(buf.slice(PEAKS_HEADER_BYTES, PEAKS_HEADER_BYTES + count * 2))
  };
}

function coarsen(src: WaveformPeaks): WaveformPeaks {
  const n = src.data.length / 2;
  const outN = Math.ceil(n / LEVEL_FACTOR);
  const data = new Int8Array(outN * 2);
  for (let o = 0; o < outN; o++) {
    let mn = 127;
    let mx = -128;
    const end = Math.min(n, (o + 1) * LEVEL_FACTOR);
    for (let i = o * LEVEL_FACTOR; i < end; i++) {
      if (src.data[i * 2] < mn) mn = src.data[i * 2];
      if (src.data[i * 2 + 1] > mx) mx = src.data[i * 2 + 1];
    }
    data[o * 2] = mn;
    data[o * 2 + 1] = mx;
  }
  return { startSec: src.startSec, bucketSec: src.bucketSec * LEVEL_FACTOR, data };
}

/** base（細かい順）から ×4 ずつ粗い段を作る。戻り値の [0] は base 自身 */
export function buildPeakLevels(base: WaveformPeaks): WaveformPeaks[] {
  const levels = [base];
  let cur = base;
  while (cur.data.length / 2 > COARSEST_MAX_COUNT) {
    cur = coarsen(cur);
    levels.push(cur);
  }
  return levels;
}

/**
 * 1 画素 = secPerPixel 秒に対し、区間長 <= secPerPixel の中で最も粗い段を選ぶ。
 * base でも区間が 1 画素より粗いときは base と needsWindow=true（窓の細かい段を取るべき）。
 */
export function pickLevel(
  levels: WaveformPeaks[],
  secPerPixel: number
): { peaks: WaveformPeaks; needsWindow: boolean } {
  const base = levels[0];
  if (base.bucketSec > secPerPixel) return { peaks: base, needsWindow: true };
  let picked = base;
  for (const l of levels) if (l.bucketSec <= secPerPixel) picked = l;
  return { peaks: picked, needsWindow: false };
}

/**
 * 画素列ごとの [min, max] を返す。長さ width × 2 の Float32Array（[min0, max0, ...]）。
 * 値は -1..1 に正規化（Int8 / 128 を -1..1 に収める）。データ範囲外の列は 0, 0。
 */
export function columnsFor(peaks: WaveformPeaks, view: PeaksView, width: number): Float32Array {
  const w = Math.max(0, Math.floor(width));
  const out = new Float32Array(w * 2);
  const count = peaks.data.length / 2;
  if (w === 0 || count === 0 || !(view.spanSec > 0) || !(peaks.bucketSec > 0)) return out;
  const spp = view.spanSec / w;
  for (let c = 0; c < w; c++) {
    const b0 = Math.floor((view.startSec + c * spp - peaks.startSec) / peaks.bucketSec);
    const b1 = Math.max(
      b0,
      Math.ceil((view.startSec + (c + 1) * spp - peaks.startSec) / peaks.bucketSec) - 1
    );
    if (b1 < 0 || b0 >= count) continue;
    let mn = 127;
    let mx = -128;
    for (let i = Math.max(0, b0); i <= Math.min(count - 1, b1); i++) {
      if (peaks.data[i * 2] < mn) mn = peaks.data[i * 2];
      if (peaks.data[i * 2 + 1] > mx) mx = peaks.data[i * 2 + 1];
    }
    out[c * 2] = Math.max(-1, mn / 128);
    out[c * 2 + 1] = Math.min(1, mx / 128);
  }
  return out;
}

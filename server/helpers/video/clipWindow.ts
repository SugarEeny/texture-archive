/** 窓の尺がこれ未満なら生成しない（切り出す意味が薄い） */
export const CLIP_MIN_SEC = 0.5;
/** 窓の尺がこれを超えたら生成しない（HW エンコーダ無しの環境でも生成時間が膨らみすぎないための上限） */
export const CLIP_MAX_SEC = 60;
/** 強制キーフレーム（= 断片）の間隔（秒） */
export const CLIP_KEYFRAME_SEC = 0.5;
/** クリップのファイル形式の印。形式を変えたら上げる（旧形式のキャッシュを ready と返さないため） */
export const CLIP_FORMAT_TAG = 'f3';

const MIN_MS = CLIP_MIN_SEC * 1000;
const MAX_MS = CLIP_MAX_SEC * 1000;

export interface ClipWindow {
  startSec: number;
  endSec: number;
  /** 窓のコマ数と fps（fps が分かる時だけ）。`-frames:v` と音声の尺をコマ数ちょうどに揃えるのに使う */
  frameCount?: number;
  fps?: number;
}

/** フレーム番号 → ms（整数へ丸める） */
const frameToMs = (frame: number, fps: number) => Math.round((frame / fps) * 1000);

/**
 * A/B(ms) と尺(ms) から切り出し窓を決める純粋関数。
 * 余白は付けず A-B ちょうど。frameRate が分かれば開始は下・終了は上へコマ境界に
 * 合わせる（A/B のコマを必ず含める）。frameRate が無い（null / 0 以下）時は
 * 合わせずに ms のまま使う（clipArgs の `-g` を fps 無しで省く流儀と同じ）。
 * 0 と尺でクランプし、窓の尺が `CLIP_MIN_SEC` 未満 / `CLIP_MAX_SEC` 超なら null。
 * ms 単位の整数演算に留め、秒への変換は最後の 1 回だけ行う。
 */
export function resolveClipWindow(
  startMs: number,
  endMs: number,
  durationMs: number,
  frameRate: number | null = null
): ClipWindow | null {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;

  let start = Math.max(0, startMs);
  let end = Math.min(durationMs, endMs);
  let frameCount: number | undefined;
  const hasFps = !!frameRate && frameRate > 0 && Number.isFinite(frameRate);
  if (hasFps) {
    // 1e-6 は「ちょうどコマ境界」の浮動小数誤差で 1 コマ外へ出ないための許容
    const startFrame = Math.floor((start * frameRate) / 1000 + 1e-6);
    let endFrame = Math.ceil((end * frameRate) / 1000 - 1e-6);
    // 尺を超えるコマは含めない
    while (endFrame > startFrame && frameToMs(endFrame, frameRate) > durationMs) endFrame--;
    frameCount = endFrame - startFrame;
    // 開始は ms へ切り捨てる（四捨五入で先頭コマの時刻を超えると -ss がそのコマを落とす）
    start = Math.floor((startFrame / frameRate) * 1000 + 1e-6);
    end = frameToMs(endFrame, frameRate);
  }
  start = Math.round(start);
  end = Math.round(end);

  const spanMs = end - start;
  if (spanMs < MIN_MS || spanMs > MAX_MS) return null;

  return {
    startSec: start / 1000,
    endSec: end / 1000,
    ...(hasFps && frameCount ? { frameCount, fps: frameRate } : {})
  };
}

/** 窓が [aMs, bMs] を覆っているか（A/B の微調整で作り直すかの判定。境界は含む） */
export function windowCovers(w: ClipWindow, aMs: number, bMs: number): boolean {
  return w.startSec * 1000 <= aMs && w.endSec * 1000 >= bMs;
}

/** 英数字以外を落とした version 文字列（キャッシュキー用） */
function sanitizeVersion(version: string): string {
  return version.replace(/[^a-zA-Z0-9]/g, '');
}

/**
 * クリップキャッシュのファイル名を組み立てる（末尾に形式の印 `CLIP_FORMAT_TAG`）。
 * 数値・固定区切り文字・sanitize 済み version のみで構成されるため、
 * パス区切りや `..` は原理的に混入しない。
 */
export function clipFileName(o: {
  contentId: number;
  fileIndex: number;
  window: ClipWindow;
  audioTrackIndex: number;
  version: string;
}): string {
  const startMs = Math.round(o.window.startSec * 1000);
  const endMs = Math.round(o.window.endSec * 1000);
  const safeVersion = sanitizeVersion(o.version);
  return `${o.contentId}_${o.fileIndex}_${startMs}_${endMs}_a${o.audioTrackIndex}_${safeVersion}_${CLIP_FORMAT_TAG}.mp4`;
}

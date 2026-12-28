/** 継ぎ目試聴の片側の長さの上限（ms） */
export const SEAM_SIDE_MS = 1000;
export const SEAM_SAMPLE_RATE = 48000;

export interface SeamPlan {
  /** 前半（[B−len, B)）の開始（秒） */
  tailStartSec: number;
  /** 後半（[A, A+len)）の開始（秒） */
  headStartSec: number;
  /** 前後それぞれの長さ（秒） */
  lengthSec: number;
}

/**
 * 区間 [a, b) の継ぎ目（B の直前 → A の直後）の窓を決める純粋関数。
 * 片側は 1 秒、区間が 1 秒より短ければ B−A に縮める（前半が A より前へはみ出さない）。
 * 不正（非整数・負・b<=a・b が尺超え）は null。durationMs が不明なら尺の検査は省く。
 */
export function planSeamPreview(
  aMs: number,
  bMs: number,
  durationMs: number | null | undefined
): SeamPlan | null {
  if (!Number.isInteger(aMs) || !Number.isInteger(bMs) || aMs < 0 || bMs <= aMs) return null;
  if (durationMs != null && bMs > durationMs) return null;
  const lenMs = Math.min(SEAM_SIDE_MS, bMs - aMs);
  return {
    tailStartSec: (bMs - lenMs) / 1000,
    headStartSec: aMs / 1000,
    lengthSec: lenMs / 1000
  };
}

/**
 * ffmpeg の引数列。同じファイルを 2 回開き、音声を再エンコードしてつなぐ
 * （-c:a copy は -ss の補正がデコードするストリームにしか掛からないので使わない）。
 */
export function buildSeamArgs(
  inputPath: string,
  plan: SeamPlan,
  audioIndex: number,
  outPath: string
): string[] {
  const t = plan.lengthSec.toFixed(3);
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    plan.tailStartSec.toFixed(3),
    '-t',
    t,
    '-i',
    inputPath,
    '-ss',
    plan.headStartSec.toFixed(3),
    '-t',
    t,
    '-i',
    inputPath,
    '-filter_complex',
    `[0:a:${audioIndex}][1:a:${audioIndex}]concat=n=2:v=0:a=1[out]`,
    '-map',
    '[out]',
    '-ac',
    '2',
    '-ar',
    String(SEAM_SAMPLE_RATE),
    '-c:a',
    'pcm_s16le',
    '-f',
    'wav',
    '-y',
    outPath
  ];
}

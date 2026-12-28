/** 全体の粗い段: 24kHz。240 サンプル = 10ms（PEAKS_BUCKET_MICROS） */
export const FULL_SAMPLE_RATE = 24_000;
export const FULL_SAMPLES_PER_BUCKET = 240;
/** 窓の細かい段: 48kHz 固定（ffprobe を挟まず、総サンプル数を窓の長さから決めるため） */
export const WINDOW_SAMPLE_RATE = 48_000;

/** 全体 peaks 用の ffmpeg 引数（PCM を標準出力へ）。-c:a copy は使わない（デコードが要る） */
export function buildFullPeaksArgs(inputPath: string, audioIndex: number): string[] {
  return [
    '-v',
    'error',
    '-nostdin',
    '-i',
    inputPath,
    '-map',
    `0:a:${audioIndex}`,
    '-vn',
    '-ac',
    '1',
    '-ar',
    String(FULL_SAMPLE_RATE),
    '-f',
    's16le',
    '-'
  ];
}

/** 窓 peaks 用。-ss / -t は入力側（高速シーク + デコードで正確に切る） */
export function buildWindowPeaksArgs(
  inputPath: string,
  audioIndex: number,
  startSec: number,
  durationSec: number
): string[] {
  return [
    '-v',
    'error',
    '-nostdin',
    '-ss',
    String(startSec),
    '-t',
    String(durationSec),
    '-i',
    inputPath,
    '-map',
    `0:a:${audioIndex}`,
    '-vn',
    '-ac',
    '1',
    '-ar',
    String(WINDOW_SAMPLE_RATE),
    '-f',
    's16le',
    '-'
  ];
}

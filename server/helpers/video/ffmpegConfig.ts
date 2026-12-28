import ffmpeg from 'fluent-ffmpeg';
import { resolveFfmpegPath, resolveFfprobePath } from './binaryPaths';

/**
 * ffmpeg / ffprobe のバイナリパスを設定する（モジュール読込時に一度だけ・副作用）。
 * FFMPEG_PATH / FFPROBE_PATH env で上書き可能（HW対応ビルドのシステム ffmpeg を指す用途）。
 * env も npm のバイナリも無ければ PATH 上の `ffmpeg` / `ffprobe` を使用する。
 */
const ffmpegPath = resolveFfmpegPath();
const ffprobePath = resolveFfprobePath();
if (ffmpegPath) ffmpeg.setFfmpegPath(ffmpegPath);
if (ffprobePath) ffmpeg.setFfprobePath(ffprobePath);

export { ffmpeg };
export const resolvedFfmpegPath = ffmpegPath;

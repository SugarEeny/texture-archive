import ffmpeg from 'fluent-ffmpeg';
import * as fs from 'fs';
import { countCbzImagePages } from './cbzReader';
import { resolveFfprobePath } from './video/binaryPaths';
import { parseFrameRate } from './video/frameRate';

const ffprobePath = resolveFfprobePath();
if (ffprobePath) ffmpeg.setFfprobePath(ffprobePath);

/** 動画・音声ファイルの長さをミリ秒で返す。取得失敗時は null */
export function getVideoAudioLength(filePath: string): Promise<number | null> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err || !metadata?.format?.duration) return resolve(null);
      resolve(Math.round(metadata.format.duration * 1000));
    });
  });
}

/** 動画ファイルの fps を返す。動画ストリームが無い/取得失敗時は null */
export function getVideoFrameRate(filePath: string): Promise<number | null> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) return resolve(null);
      const video = metadata?.streams?.find((s) => s.codec_type === 'video');
      resolve(parseFrameRate(video?.r_frame_rate));
    });
  });
}

/** CBZ（ZIP）ファイルの画像ページ数を返す。取得失敗時は null */
export function getCbzPageCount(filePath: string): Promise<number | null> {
  return countCbzImagePages(filePath);
}

/** フォルダ直下のファイル数を返す。取得失敗時は null */
export function getFolderFileCount(dirPath: string): number | null {
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    return entries.filter((e) => e.isFile()).length;
  } catch {
    return null;
  }
}

/** contentTypeId に応じてファイル長を返す。対応外は null */
export async function getContentLength(
  filePath: string,
  contentTypeId: string | null | undefined
): Promise<number | null> {
  // PDF は finalize 側で直接 getPdfPageCount を使うため、ここでは as-is
  if (contentTypeId === 'manga' || contentTypeId === 'cg') {
    return getCbzPageCount(filePath);
  }
  if (contentTypeId === 'video' || contentTypeId === 'voice' || contentTypeId === 'audio') {
    return getVideoAudioLength(filePath);
  }
  return null;
}

/** contentTypeId が video のとき fps を返す。それ以外は null */
export async function getContentFrameRate(
  filePath: string,
  contentTypeId: string | null | undefined
): Promise<number | null> {
  if (contentTypeId !== 'video') return null;
  return getVideoFrameRate(filePath);
}

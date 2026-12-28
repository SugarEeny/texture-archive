/**
 * 責務: サムネ未設定の動画作品に、先頭の動画ファイルのフレームからサムネを作る（finalize の最後の受け皿）。
 * 利用元: processMainSlot / processVariantSlot
 * 注意: 作品追加画面の自動サムネはブラウザの <video> で切り出すため、ブラウザが読めない動画
 *       （HEVC の mkv / avi / wmv / flv、Safari からの mkv 等）では付かない。ffmpeg で読めるサーバ側で補う。
 *       失敗しても登録は止めない（PDF の表紙生成 generatePdfCover と同じ扱い）。
 */
import type { PrismaClient } from '../prismaClient';
import { extractFrameJpeg } from './frameThumbnail';
import { resolveVideoFile } from './videoSource';
import { processThumbnail, saveContentThumbnail } from '../thumbnail';
import { logger } from '../logger';

/** 作品追加画面の自動サムネの既定位置（useVideoThumbnailOffset の DEFAULT_OFFSET）に揃える */
const DEFAULT_FRAME_MS = 3000;

/** finalize を 1 本の動画のハングで止めないための上限 */
const EXTRACT_TIMEOUT_MS = 60_000;

/** 切り出す位置。尺を超えると ffmpeg が 0 バイトを返すので、短い動画は尺の半分に寄せる */
export function pickFrameMs(durationMs: number | null): number {
  if (!durationMs || durationMs <= 0) return 0;
  return Math.min(DEFAULT_FRAME_MS, Math.floor(durationMs / 2));
}

export interface GenerateVideoThumbnailOpts {
  db: PrismaClient;
  dataDir: string;
  contentId: number;
  /** 文字列ならユーザーが選んだサムネがあるので何もしない */
  existingThumbnailPath: string | null;
  onThumbnail?: () => void;
}

export async function generateVideoThumbnailIfMissing(
  opts: GenerateVideoThumbnailOpts
): Promise<void> {
  if (opts.existingThumbnailPath) return;
  try {
    opts.onThumbnail?.();
    const video = await resolveVideoFile(opts.db, opts.dataDir, opts.contentId, 0);
    const jpeg = await extractFrameJpeg(video.absolutePath, pickFrameMs(video.durationMs), {
      timeoutMs: EXTRACT_TIMEOUT_MS
    });
    await saveContentThumbnail(opts.db, opts.dataDir, opts.contentId, await processThumbnail(jpeg));
  } catch (err) {
    logger.warn('finalizeVideoThumbnail', 'video thumbnail generation failed', {
      contentId: opts.contentId,
      err
    });
  }
}

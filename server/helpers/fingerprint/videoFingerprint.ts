import { isDegenerateImageHash } from '../duplicates/fingerprintQuality';
import { computeDHash64 } from '../perceptualHash';
import { extractFrameJpeg } from '../video/frameThumbnail';
import { framePositions } from './framePositions';

/**
 * 動画から代表フレームを抜いて指紋にする。
 *
 * 画像と違って**位置で選んでよい**。同じ動画の別画質版はタイムラインが一致するため、
 * 相対位置で取れば同じ場面が取れる（実測: 1/10 サイズへの再エンコードでも
 * 16 点中 10 点が距離 3 以内、1 点以上のブロック一致は 16 点中ほぼ確実）。
 */

/** 1 フレーム抽出の上限。実測は 80〜520ms なので、超えたらハングとみなす */
const FRAME_TIMEOUT_MS = 30_000;

export type FrameExtractor = (filePath: string, ms: number) => Promise<Buffer>;

export const defaultFrameExtract: FrameExtractor = (filePath, ms) =>
  extractFrameJpeg(filePath, ms, { timeoutMs: FRAME_TIMEOUT_MS });

export interface VideoFingerprintPoint {
  posMs: number;
  hash: string;
}

/**
 * 代表フレームの dHash を集める。
 *
 * 1 フレームの失敗で 1 本を止めない。バッチは数千本を回すので、壊れたファイルや
 * シークできない位置があっても残りで判定できるようにする。
 *
 * 縮退したフレーム（黒画面・単色カット）は採らない。また**同じ絵が並ぶ動画では
 * 1 点に畳む** — 畳まないと静止画スライドショー的な動画が「16 点中 16 点一致」に
 * なり、別作品でも高スコアが出てしまう。
 */
export async function extractVideoFingerprints(
  filePath: string,
  durationMs: number,
  count: number,
  extract: FrameExtractor = defaultFrameExtract
): Promise<VideoFingerprintPoint[]> {
  const seen = new Set<string>();
  const out: VideoFingerprintPoint[] = [];

  for (const posMs of framePositions(durationMs, count)) {
    try {
      const hash = await computeDHash64(await extract(filePath, posMs));
      if (isDegenerateImageHash(hash).degenerate) continue;
      if (seen.has(hash)) continue;
      seen.add(hash);
      out.push({ posMs, hash });
    } catch {
      continue;
    }
  }
  return out;
}

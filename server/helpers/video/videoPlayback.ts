import type { VideoQuality, CodecSupport } from './decidePlayback';

const QUALITIES: readonly VideoQuality[] = ['original', '1080p', '720p', '480p', '360p'];
const SCALED_HEIGHTS: Record<Exclude<VideoQuality, 'original'>, number> = {
  '1080p': 1080,
  '720p': 720,
  '480p': 480,
  '360p': 360
};

/** クエリの画質指定を検証して返す。不正・未指定は 'original' */
export function parseQuality(raw: unknown): VideoQuality {
  return typeof raw === 'string' && QUALITIES.includes(raw as VideoQuality)
    ? (raw as VideoQuality)
    : 'original';
}

/** クライアントのデコード能力ヒント（?hevc=1&av1=1）。h264 は常に true */
export function parseClientCodecs(query: Record<string, unknown>): CodecSupport {
  const on = (v: unknown) => v === '1' || v === 'true';
  return { h264: true, hevc: on(query.hevc), av1: on(query.av1) };
}

/**
 * クエリの音声トラック指定（?a=N）を検証して返す。
 * parseInt の甘さ（'1abc' → 1）を避けるため非負整数の文字列だけを厳密に受け付ける。
 * 不正・未指定は null（既定トラックへ丸める）。
 */
export function parseAudioTrack(raw: unknown): number | null {
  return typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : null;
}

/**
 * 選択可能な画質を返す（original は常に含む）。ソース高さ以上の画質は、
 * 同じ解像度へ変換し直すだけ（劣化して手間だけ増える）なので original と重複させず出さない。
 */
export function availableQualities(height: number | null): VideoQuality[] {
  if (!height) return [...QUALITIES];
  const scaled = (['1080p', '480p', '360p', '720p'] as const)
    .filter((q) => SCALED_HEIGHTS[q] < height)
    .sort((a, b) => SCALED_HEIGHTS[b] - SCALED_HEIGHTS[a]);
  return ['original', ...scaled];
}

/**
 * 要求画質を実際に使う画質へ丸める。一覧（availableQualities）に無い画質は original。
 * 端末の既定画質（例 1080p）は書き換えずに送られてくるため、ここで丸めて original と同じ再生にする。
 */
export function effectiveQuality(requested: VideoQuality, height: number | null): VideoQuality {
  return availableQualities(height).includes(requested) ? requested : 'original';
}

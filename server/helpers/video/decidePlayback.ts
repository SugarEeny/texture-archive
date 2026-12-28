export type OutputCodec = 'h264' | 'hevc' | 'av1';
export type VideoQuality = 'original' | '1080p' | '720p' | '480p' | '360p';

/** サーバがエンコード可能 / クライアントがデコード可能なコーデック集合 */
export interface CodecSupport {
  h264: boolean;
  hevc: boolean;
  av1: boolean;
}

export interface DecidePlaybackInput {
  sourceContainer: string;
  sourceVideoCodec: string;
  sourceAudioCodec: string | null;
  sourceHeight: number | null;
  requestedQuality: VideoQuality;
  clientCodecs: CodecSupport;
  serverCodecs: CodecSupport;
  preferredCodec: OutputCodec;
  /** 音声ストリームの本数。省略時は単音声（従来どおり）扱い */
  audioTrackCount?: number;
  /** 既定トラックの相対 index（音声なしは null）。省略時は 0 番扱い */
  defaultAudioTrack?: number | null;
  /** 要求された相対 index（未指定は null）。省略時は未指定扱い */
  requestedAudioTrack?: number | null;
}

export type PlaybackDecision =
  | { mode: 'direct' }
  | { mode: 'hls'; codec: OutputCodec; height: number | null };

const DIRECT_CONTAINERS = new Set(['mp4', 'm4v', 'mov']);
const DIRECT_AUDIO = new Set(['aac', 'mp3']);
const QUALITY_HEIGHTS: Record<Exclude<VideoQuality, 'original'>, number> = {
  '1080p': 1080,
  '720p': 720,
  '480p': 480,
  '360p': 360
};

/** ffprobe のコーデック表記を出力コーデック語彙へ正規化（h265 → hevc 等） */
export function normalizeVideoCodec(raw: string): string {
  const c = raw.trim().toLowerCase();
  return c === 'h265' ? 'hevc' : c;
}

function isVideoDirectPlayable(codec: string, client: CodecSupport): boolean {
  const c = normalizeVideoCodec(codec);
  if (c === 'h264') return true;
  if (c === 'hevc') return client.hevc;
  if (c === 'av1') return client.av1;
  return false;
}

function isAudioDirectPlayable(audio: string | null): boolean {
  return audio === null || DIRECT_AUDIO.has(audio.trim().toLowerCase());
}

/**
 * ダイレクト再生ではサーバが音声トラックを選べない。多音声 mp4 はブラウザによって
 * 鳴る音が変わりうる（Chromium は概ねファイル順の先頭、Safari は enabled フラグ）ため、
 * 「既定トラックが先頭(0)」かつ「要求も先頭(0)または未指定」の時だけ許可する。
 * この2条件が揃えば「先頭を鳴らす」規則でも「既定を鳴らす」規則でも同じ0番になり、
 * 表示と実際に鳴る音が構造的にズレない。単音声/無音声はブラウザ差が生まれないため無条件許可。
 */
function isDefaultAudioSelection(input: DecidePlaybackInput): boolean {
  const count = input.audioTrackCount ?? 0;
  if (count <= 1) return true;
  const requested = input.requestedAudioTrack ?? null;
  return input.defaultAudioTrack === 0 && (requested === null || requested === 0);
}

function canDirectPlay(input: DecidePlaybackInput): boolean {
  return (
    input.requestedQuality === 'original' &&
    DIRECT_CONTAINERS.has(input.sourceContainer.trim().toLowerCase()) &&
    isVideoDirectPlayable(input.sourceVideoCodec, input.clientCodecs) &&
    isAudioDirectPlayable(input.sourceAudioCodec) &&
    isDefaultAudioSelection(input)
  );
}

/** 優先コーデック → h264 の順で、サーバencode可 ∧ クライアントdecode可 な最初を選ぶ */
export function chooseOutputCodec(
  preferred: OutputCodec,
  server: CodecSupport,
  client: CodecSupport
): OutputCodec {
  for (const c of [preferred, 'h264'] as const) {
    if (server[c] && client[c]) return c;
  }
  return 'h264';
}

/** 目標高さを解決。original は原解像度維持(null)、明示画質はソース高さでクランプ */
export function resolveTargetHeight(
  quality: VideoQuality,
  sourceHeight: number | null
): number | null {
  if (quality === 'original') return null;
  const requested = QUALITY_HEIGHTS[quality];
  return sourceHeight ? Math.min(requested, sourceHeight) : requested;
}

/**
 * ソース特性・要求画質・両端のコーデック能力から、
 * ダイレクト再生(MP4 Range) か HLS トランスコード(+出力コーデック/高さ) かを決める純粋関数。
 */
export function decidePlayback(input: DecidePlaybackInput): PlaybackDecision {
  if (canDirectPlay(input)) return { mode: 'direct' };
  return {
    mode: 'hls',
    codec: chooseOutputCodec(input.preferredCodec, input.serverCodecs, input.clientCodecs),
    height: resolveTargetHeight(input.requestedQuality, input.sourceHeight)
  };
}

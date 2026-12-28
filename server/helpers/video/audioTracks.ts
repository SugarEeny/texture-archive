import type { FfprobeStream } from 'fluent-ffmpeg';

/** 音声トラック1本の情報。index は音声ストリーム内の 0 始まり相対 index（-map 0:a:N の N） */
export interface VideoAudioTrack {
  index: number;
  /** ISO 言語タグ（tags.language）。無ければ null。表示名への変換はフロントの責務 */
  language: string | null;
  title: string | null;
  channels: number | null;
  /** codec_name を小文字化したもの */
  codec: string | null;
  isDefault: boolean;
}

// FfprobeStream は tags を index signature（any）でしか持たないため、
// 実際に読む形だけを局所型で明示して any を避ける。
interface AudioStreamTags {
  language?: string;
  title?: string;
  handler_name?: string;
  HANDLER_NAME?: string;
}

type AudioProbeStream = FfprobeStream & { tags?: AudioStreamTags };

/** 空文字列・未設定を null に丸める */
function normalizeTag(value: string | undefined): string | null {
  return value ? value : null;
}

/** 前後の空白を落とし、空文字になったら「無い」扱いで null */
function trimOrNull(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

// ffmpeg/各種ツールがトラック名未設定時に自動で入れる汎用 handler 名（小文字化して保持）。
// Stereo/Mono/Surround は HandBrake が既定で入れる名前で、チャンネル数表記と
// 重複するだけで見分けの役に立たないため除外する。
const GENERIC_HANDLER_NAMES = new Set(
  [
    'SoundHandler',
    'Sound Handler',
    'AudioHandler',
    'Core Media Audio',
    'Apple Sound Media Handler',
    'Sound Media Handler',
    'GPAC ISO Audio Handler',
    'L-SMASH Audio Handler',
    'Bento4 Sound Handler',
    'Mainconcept MP4 Sound Media Handler',
    'Stereo',
    'Mono',
    'Surround'
  ].map((s) => s.toLowerCase())
);
const GENERIC_HANDLER_PREFIX = 'iso media file produced by google inc.';

/** 汎用 handler 名かどうか（大文字小文字を無視）。表に無い名前はそのままタイトルにする（害は無い） */
function isGenericHandlerName(name: string): boolean {
  const lower = name.toLowerCase();
  return GENERIC_HANDLER_NAMES.has(lower) || lower.startsWith(GENERIC_HANDLER_PREFIX);
}

/**
 * トラック名を tags.title → tags.handler_name/HANDLER_NAME の優先順で決める。
 * mp4 は per-stream の title を保存しないため handler_name を見る必要がある
 * （mkv は title が残るのでそちらを優先する）。汎用 handler 名は無いものとして null にする。
 */
function trackNameOf(tags: AudioStreamTags | undefined): string | null {
  const title = trimOrNull(tags?.title);
  if (title) return title;
  const handlerName = trimOrNull(tags?.handler_name) ?? trimOrNull(tags?.HANDLER_NAME);
  return handlerName && !isGenericHandlerName(handlerName) ? handlerName : null;
}

/**
 * ffprobe の streams から音声ストリームだけを出現順に抽出し、
 * 音声ストリーム内の 0 始まり相対 index（-map 0:a:N の N）を振り直す。
 * probe 失敗時（streams が undefined）は空配列に縮退する。
 */
export function collectAudioTracks(streams: FfprobeStream[] | undefined): VideoAudioTrack[] {
  if (!streams) return [];
  return streams
    .filter((s): s is AudioProbeStream => s.codec_type === 'audio')
    .map((s, index) => ({
      index,
      language: normalizeTag(s.tags?.language),
      title: trackNameOf(s.tags),
      channels: s.channels ?? null,
      codec: s.codec_name ? s.codec_name.toLowerCase() : null,
      isDefault: s.disposition?.default === 1
    }));
}

/** 既定トラックの相対 index。disposition.default が立つ最初のトラック、無ければ 0。音声が無ければ null */
export function defaultAudioTrackIndex(tracks: VideoAudioTrack[]): number | null {
  if (tracks.length === 0) return null;
  const withDefault = tracks.find((t) => t.isDefault);
  return withDefault ? withDefault.index : 0;
}

/** 要求 index が範囲内ならそのまま採用し、範囲外・未指定（null）なら既定トラックへ丸める */
export function resolveAudioTrack(
  tracks: VideoAudioTrack[],
  requested: number | null
): number | null {
  if (requested !== null && tracks.some((t) => t.index === requested)) return requested;
  return defaultAudioTrackIndex(tracks);
}

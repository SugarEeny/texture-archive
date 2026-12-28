import type { OutputCodec } from './decidePlayback';

export interface MediaPlaylistInput {
  durationMs: number;
  segmentSeconds: number;
  initUri?: string;
  segmentUri?: (index: number) => string;
}

export interface MasterPlaylistInput {
  mediaUri: string;
  bandwidth: number;
  codecs?: string;
  width?: number | null;
  height?: number | null;
}

const VIDEO_CODEC_ATTR: Record<OutputCodec, string> = {
  h264: 'avc1.640028',
  hevc: 'hvc1.1.6.L93.B0',
  av1: 'av01.0.08M.08'
};
const AAC_ATTR = 'mp4a.40.2';

/** 出力コーデックに対応する HLS CODECS 属性（映像+AAC音声） */
export function hlsCodecsAttribute(codec: OutputCodec): string {
  return `${VIDEO_CODEC_ATTR[codec]},${AAC_ATTR}`;
}

/**
 * 長さとセグメント長から VOD 形式の fMP4 メディアプレイリストを生成する純粋関数。
 * セグメント実体はオンデマンドで生成する前提（プレイリストは長さから算出）。
 */
export function buildMediaPlaylist(input: MediaPlaylistInput): string {
  const { durationMs, segmentSeconds } = input;
  const initUri = input.initUri ?? 'init.mp4';
  const segUri = input.segmentUri ?? ((i: number) => `seg_${i}.m4s`);
  const durationSec = Math.max(0, durationMs / 1000);
  const count = Math.ceil(durationSec / segmentSeconds);

  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    `#EXT-X-TARGETDURATION:${Math.ceil(segmentSeconds)}`,
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-PLAYLIST-TYPE:VOD',
    `#EXT-X-MAP:URI="${initUri}"`
  ];
  for (let i = 0; i < count; i++) {
    const dur = i < count - 1 ? segmentSeconds : durationSec - segmentSeconds * (count - 1);
    lines.push(`#EXTINF:${dur.toFixed(6)},`, segUri(i));
  }
  lines.push('#EXT-X-ENDLIST');
  return lines.join('\n') + '\n';
}

/** 単一レンディションのマスタープレイリストを生成する純粋関数 */
export function buildMasterPlaylist(input: MasterPlaylistInput): string {
  const attrs = [`BANDWIDTH=${input.bandwidth}`];
  if (input.codecs) attrs.push(`CODECS="${input.codecs}"`);
  if (input.width && input.height) attrs.push(`RESOLUTION=${input.width}x${input.height}`);
  return (
    ['#EXTM3U', '#EXT-X-VERSION:7', `#EXT-X-STREAM-INF:${attrs.join(',')}`, input.mediaUri].join(
      '\n'
    ) + '\n'
  );
}

// 音声トラックの表示ラベル。再生 UI（ビューアー / キュー / ミニプレイヤー /
// MediaSession / カードのトラックリスト / 詳細のファイル一覧）は必ずここを通し、
// 呼び出し側で `?? fileName` のようなフォールバックを書かない。

import { stripFileExtension } from './fileUtils';
import { fileDisplayName } from './fileDisplayName';

export interface TrackLabelSource {
  trackTitle?: string | null;
  trackArtist?: string | null;
  /** 採録から取り込んだ元の名前。あれば保存名（0001.mp3）より優先して見せる */
  originalName?: string | null;
  fileName: string | null;
  fileIndex: number;
}

/** 空文字・空白だけの値は「無い」とみなす */
const filled = (v: string | null | undefined): string | null => v?.trim() || null;

/** トラックの表示名。曲名 → 元の名前 → 保存名（どちらも拡張子を除く）→ 「トラック N」 */
export function audioTrackTitle(track: TrackLabelSource): string {
  const title = filled(track.trackTitle);
  if (title) return title;
  const name = filled(fileDisplayName(track));
  if (name) return stripFileExtension(name);
  return `トラック ${track.fileIndex + 1}`;
}

/** トラックのアーティスト。無ければ null（曲名と違いファイル名へは落とさない） */
export function audioTrackArtist(track: TrackLabelSource): string | null {
  return filled(track.trackArtist);
}

/**
 * 全トラックに共通するアーティスト。1件でも欠けている / 割れていれば null。
 * null は「コンピレーション等でトラックごとに歌い手が違う」の合図で、
 * その場合だけ各行にアーティストを出す（単一アーティストの作品で全行に
 * 同じ名前が並ぶのを避ける）。
 */
export function commonTrackArtist(tracks: readonly TrackLabelSource[]): string | null {
  if (tracks.length === 0) return null;
  const first = audioTrackArtist(tracks[0]);
  if (!first) return null;
  return tracks.every((t) => audioTrackArtist(t) === first) ? first : null;
}

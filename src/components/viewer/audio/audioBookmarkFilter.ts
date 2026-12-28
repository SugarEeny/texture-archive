import type { BookmarkEntry } from '../list/bookmarkEntry';

/** 音声のしおり一覧の絞り込み: すべて / 曲単体 / 位置（点・範囲） */
export type AudioBookmarkFilter = 'all' | 'track' | 'position';

export function filterAudioBookmarkEntries(
  entries: readonly BookmarkEntry[],
  filter: AudioBookmarkFilter
): BookmarkEntry[] {
  if (filter === 'all') return [...entries];
  return entries.filter((e) => e.isWholeTrack === (filter === 'track'));
}

/** タブの件数表示用。 */
export function countAudioBookmarkEntries(entries: readonly BookmarkEntry[]): {
  all: number;
  track: number;
  position: number;
} {
  const track = entries.filter((e) => e.isWholeTrack).length;
  return { all: entries.length, track, position: entries.length - track };
}

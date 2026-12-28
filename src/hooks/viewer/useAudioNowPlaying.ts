/**
 * 責務: 音楽ビューアーの「いま再生中」まわりの表示用 props を作る。左パネル（AudioNowPlayingCard）・
 *       キューの曲ブックマーク印・ブックマークタブの空状態「この曲をブックマーク」が使う値を
 *       すべて useMemo / useCallback で安定させて返す。
 * 利用元: AudioViewerBody
 * 依存: useArtworkPalette（全体の背景のグラデーションの色）/ audioTrackLabel（audioTrackTitle）/ progressLabel（formatMs）/
 *       useMomentEditor の bookmarks・toggleTrack・trackBusy
 * 注意:
 *   - AudioViewerBody は timeupdate（約 4Hz）で再描画される。ここで返す値は再生位置に依存させない。
 *   - 曲単体ブックマーク（kind === 'file'）と、そのトグルは「開いている作品を再生中」のときだけ有効。
 *     他作品再生中は content.bookmarks が別作品のものなので、トグル・件数・印をすべて空にする
 *     （circle も同じ理由で null）。
 *   - toggleTrack は毎レンダー作り直されるので ref 越しに呼び、渡す関数の同一性を保つ。
 *   - circle は購入（purchase）の publisherName。作者から買った作品は空文字なので null になる。
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useArtworkPalette } from './useArtworkPalette';
import { audioTrackTitle } from '../../utils/audioTrackLabel';
import { formatMs } from '../../utils/progressLabel';
import type { AudioQueueItem } from '../../utils/audioQueue';
import type { ContentDetail, ContentDetailBookmark } from '../../types/ui';

interface Args {
  content: ContentDetail;
  queue: AudioQueueItem[];
  currentIndex: number;
  currentItem: AudioQueueItem | null;
  bookmarks: ContentDetailBookmark[];
  toggleTrack: (fileIndex: number) => Promise<void>;
  trackBusy: boolean;
}

const NO_SELECTION = '再生するトラックを選択してください';

export function useAudioNowPlaying({
  content,
  queue,
  currentIndex,
  currentItem,
  bookmarks,
  toggleTrack,
  trackBusy
}: Args) {
  const playingOwn = currentItem != null && currentItem.contentId === content.id;
  const currentFileIndex = currentItem?.fileIndex ?? 0;
  const artworkUrl = currentItem?.thumbnailUrl ?? null;
  const palette = useArtworkPalette(artworkUrl);

  const toggleRef = useRef(toggleTrack);
  useEffect(() => {
    toggleRef.current = toggleTrack;
  });
  const toggleFile = useCallback((fileIndex: number) => {
    void toggleRef.current(fileIndex);
  }, []);
  const toggleCurrent = useCallback(
    () => toggleFile(currentFileIndex),
    [toggleFile, currentFileIndex]
  );

  const bookmarkedFileIndexes = useMemo(() => {
    const set = new Set<number>();
    for (const b of bookmarks) if (b.kind === 'file') set.add(b.fileIndex);
    return set;
  }, [bookmarks]);
  const trackBookmarkCount = useMemo(
    () => (playingOwn ? bookmarks.filter((b) => b.fileIndex === currentFileIndex).length : 0),
    [playingOwn, bookmarks, currentFileIndex]
  );
  const bookmarked = playingOwn && bookmarkedFileIndexes.has(currentFileIndex);

  const position = useMemo(
    () => (currentItem && currentIndex >= 0 ? { index: currentIndex, total: queue.length } : null),
    [currentItem, currentIndex, queue.length]
  );
  const next = useMemo(() => {
    const n = currentIndex >= 0 ? queue[currentIndex + 1] : undefined;
    if (!n) return null;
    const durationLabel = n.durationMs != null ? formatMs(n.durationMs) : '';
    return { title: audioTrackTitle(n), durationLabel };
  }, [queue, currentIndex]);

  const title = currentItem ? audioTrackTitle(currentItem) : NO_SELECTION;
  const workTitle = currentItem?.contentTitle ?? '';
  const circle = playingOwn && content.platformType === 'purchase' ? content.publisherName : null;
  const onToggleBookmark = playingOwn ? toggleCurrent : undefined;

  const card = useMemo(
    () => ({
      artworkUrl,
      position,
      title,
      workTitle,
      circle: circle || null,
      next,
      trackBookmarkCount,
      bookmarked,
      busy: trackBusy,
      onToggleBookmark
    }),
    [
      artworkUrl,
      position,
      title,
      workTitle,
      circle,
      next,
      trackBookmarkCount,
      bookmarked,
      trackBusy,
      onToggleBookmark
    ]
  );

  const fileCount = bookmarkedFileIndexes.size;
  const headerNote = useMemo(
    () => (fileCount > 0 ? ` · ブックマーク済み ${fileCount}` : undefined),
    [fileCount]
  );
  const queueBookmark = useMemo(
    () => ({
      bookmarkedFileIndexes,
      bookmarkContentId: content.id,
      onToggleBookmark: toggleFile,
      headerNote
    }),
    [bookmarkedFileIndexes, content.id, toggleFile, headerNote]
  );

  return { card, queueBookmark, onAddTrack: onToggleBookmark, palette };
}

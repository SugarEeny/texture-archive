import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatTime } from '../../../utils/formatTime';
import {
  ViewerBookmarkEmptyState,
  type BookmarkEmptyChoice
} from '../list/ViewerBookmarkEmptyState';
import {
  ViewerBookmarkSplitLayout,
  type BookmarkDetailSlot,
  type BookmarkRowSlot
} from '../list/ViewerBookmarkSplitLayout';
import { buildAudioBookmarkEntries, type BookmarkEntry } from '../list/bookmarkEntry';
import { resolveCurrentTrackBookmarkId } from '../list/bookmarkCurrent';
import { AudioBookmarkListRow } from './AudioBookmarkListRow';
import { AudioBookmarkDetail } from './AudioBookmarkDetail';
import { AudioBookmarkFilterBar } from './AudioBookmarkFilterBar';
import {
  countAudioBookmarkEntries,
  filterAudioBookmarkEntries,
  type AudioBookmarkFilter
} from './audioBookmarkFilter';
import type { ContentDetailBookmark, ContentDetailFile } from '../../../types/ui';
import type { MomentAnnotationMap } from '../../../hooks/viewer/useVideoMomentAnnotations';

interface Props {
  /** 全 fileIndex のしおり（音声はトラックを跨いで一覧する） */
  bookmarks: ContentDetailBookmark[];
  annotations: MomentAnnotationMap;
  files: ContentDetailFile[];
  /** この作品で鳴っているトラック。ほかの作品の再生中は null（再生中の印・現在地へ・ループを出さない） */
  playingFileIndex: number | null;
  /** 今の再生位置（ms） */
  currentMs: number;
  /** そのしおりの位置から再生する（ほかの作品の再生中ならこの作品へ切り替える） */
  onPlay: (bookmark: ContentDetailBookmark) => void;
  onEdit: (bookmark: ContentDetailBookmark) => void;
  onDelete: (bookmark: ContentDetailBookmark) => void;
  /** 0 件の空状態から今の時刻に足す。ほかの作品の再生中は渡さない（ボタンを出さない） */
  onAdd?: (ms: number) => Promise<void>;
  /** 0 件の空状態から今のトラックそのものに足す。ほかの作品の再生中は渡さない */
  onAddTrack?: () => void | Promise<void>;
  onLoop: (startMs: number, endMs: number) => void;
}

const DESCRIPTION = '聴いている場所に印を付けると、あとで同じ場所から再生できます。';
const DESCRIPTION_OTHER = 'ほかの作品の再生中は追加できません。';

/**
 * 音楽ビューアーの「しおり」タブ（案 A）。0 件 = 空状態 / 1 件以上 = 一覧 400px + 詳細ペイン
 * （右列が 48rem 未満なら一覧のみ + 下シート）。並びはトラック順 → 時刻順。骨組みは画像・動画と共用。
 */
export function AudioBookmarkListBody({
  bookmarks,
  annotations,
  files,
  playingFileIndex,
  currentMs,
  onPlay,
  onEdit,
  onDelete,
  onAdd,
  onAddTrack,
  onLoop
}: Props) {
  const fileMap = useMemo(() => new Map(files.map((f) => [f.fileIndex, f])), [files]);
  const allEntries = useMemo(
    () => buildAudioBookmarkEntries({ bookmarks, annotations, files: fileMap }),
    [bookmarks, annotations, fileMap]
  );
  // 開くたび「すべて」。曲単体が 0 件になったら絞り込みの帯ごと消えるので「すべて」に戻す
  const [filter, setFilter] = useState<AudioBookmarkFilter>('all');
  const counts = useMemo(() => countAudioBookmarkEntries(allEntries), [allEntries]);
  const effectiveFilter = counts.track === 0 ? 'all' : filter;
  const entries = useMemo(
    () => filterAudioBookmarkEntries(allEntries, effectiveFilter),
    [allEntries, effectiveFilter]
  );
  const currentId = resolveCurrentTrackBookmarkId(entries, playingFileIndex, currentMs);

  // currentMs は再生中に毎回変わり、親も関数を毎回作り直す。行は memo なので、▶ の関数は
  // 最新の props を ref 越しに読んで同一性を保つ（全行の再描画を避ける）
  const latest = useRef({ onPlay });
  useLayoutEffect(() => {
    latest.current = { onPlay };
  });
  const handlePlay = useCallback((entry: BookmarkEntry) => {
    latest.current.onPlay(entry.bookmark);
  }, []);

  if (allEntries.length === 0) {
    const choices: BookmarkEmptyChoice[] = [];
    if (onAdd) {
      choices.push({
        label: `今の時刻（${formatTime(currentMs / 1000)}）をブックマーク`,
        run: () => onAdd(currentMs)
      });
    }
    if (onAddTrack) {
      choices.push({ label: 'この曲をブックマーク', run: async () => onAddTrack() });
    }
    return (
      <ViewerBookmarkEmptyState
        title='ブックマークはまだありません'
        description={onAdd ? DESCRIPTION : DESCRIPTION_OTHER}
        primary
        choiceRows={choices.length > 0 ? [choices] : []}
      />
    );
  }

  const onThisTrack = (entry: BookmarkEntry) => entry.bookmark.fileIndex === playingFileIndex;
  const renderRow = (entry: BookmarkEntry, slot: BookmarkRowSlot) => (
    <AudioBookmarkListRow key={entry.id} entry={entry} onPlay={handlePlay} {...slot} />
  );
  const renderDetail = (entry: BookmarkEntry, slot: BookmarkDetailSlot) => (
    <AudioBookmarkDetail
      entry={entry}
      {...slot}
      playheadMs={onThisTrack(entry) ? currentMs : null}
      current={entry.id === currentId}
      canLoop={entry.isRange && onThisTrack(entry)}
      onPlay={handlePlay}
      onLoop={(e) => e.positionEnd != null && onLoop(e.position, e.positionEnd)}
      onEdit={onEdit}
      onDelete={() => onDelete(entry.bookmark)}
    />
  );

  return (
    <ViewerBookmarkSplitLayout
      entries={entries}
      currentId={currentId}
      orderLabel='曲順'
      listBarLeading={
        counts.track > 0 ? (
          <AudioBookmarkFilterBar counts={counts} value={effectiveFilter} onChange={setFilter} />
        ) : undefined
      }
      listWidthClass='w-100'
      sheetTitle='ブックマークの詳細'
      renderRow={renderRow}
      renderDetail={renderDetail}
    />
  );
}

import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { formatTime } from '../../../utils/formatTime';
import { ViewerBookmarkEmptyState } from './ViewerBookmarkEmptyState';
import { ViewerBookmarkSplit } from './ViewerBookmarkSplit';
import { buildVideoBookmarkEntries, type BookmarkEntry } from './bookmarkEntry';
import { resolveCurrentMomentBookmarkId } from './bookmarkCurrent';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { MomentAnnotationMap } from '../../../hooks/viewer/useVideoMomentAnnotations';

interface Props {
  contentId: number;
  bookmarks: ContentDetailBookmark[];
  annotations: MomentAnnotationMap;
  /** 今の再生位置（ms）。「表示中」の行と、空状態の追加位置に使う */
  currentMs: number;
  onGoto: (ms: number) => void;
  onEdit: (bookmark: ContentDetailBookmark) => void;
  onDelete: (bookmarkId: number) => void;
  /** 0 件の空状態から今の時刻に点のしおりを足す */
  onAdd: (ms: number) => Promise<void>;
  onClose: () => void;
  /** 渡されたときだけ、範囲の詳細に「ループ再生」を出す */
  onLoop?: (positionStart: number, positionEnd: number) => void;
}

const DESCRIPTION = '気に入った場面を残しておくと、ここから一覧で選んで戻れます。';

/** 動画ブックマーク一覧ボディ（0 件 = 空状態 / 1 件以上 = 一覧 + 詳細ペイン・時刻昇順）。 */
export function VideoBookmarkListBody({
  contentId,
  bookmarks,
  annotations,
  currentMs,
  onGoto,
  onEdit,
  onDelete,
  onAdd,
  onClose,
  onLoop
}: Props) {
  const entries = useMemo(
    () => buildVideoBookmarkEntries(contentId, bookmarks, annotations),
    [contentId, bookmarks, annotations]
  );
  const currentId = resolveCurrentMomentBookmarkId(entries, currentMs);

  // currentMs は再生中に毎回変わり、親も onGoto / onClose を毎回作り直す。行は memo なので、
  // 移動の関数は最新の props を ref 越しに読んで同一性を保つ（全行の再描画を避ける）
  const latest = useRef({ onGoto, onClose });
  useLayoutEffect(() => {
    latest.current = { onGoto, onClose };
  });
  const handleGoto = useCallback((entry: BookmarkEntry) => {
    latest.current.onGoto(entry.position);
    latest.current.onClose();
  }, []);
  // 一覧の行・詳細は「実行してモーダルを閉じる」流儀（移動と同じ）。渡されたときだけループを出す
  const handleLoop = useMemo(
    () =>
      onLoop
        ? (entry: BookmarkEntry) => {
            if (entry.positionEnd == null) return;
            onLoop(entry.position, entry.positionEnd);
            onClose();
          }
        : undefined,
    [onLoop, onClose]
  );

  if (entries.length === 0) {
    return (
      <ViewerBookmarkEmptyState
        description={DESCRIPTION}
        choiceRows={[
          [
            {
              label: `今の時刻（${formatTime(currentMs / 1000)}）をブックマーク`,
              run: () => onAdd(currentMs)
            }
          ]
        ]}
      />
    );
  }

  return (
    <ViewerBookmarkSplit
      entries={entries}
      currentId={currentId}
      orderLabel='時刻順'
      onGoto={handleGoto}
      onEdit={onEdit}
      onDelete={onDelete}
      onLoop={handleLoop}
    />
  );
}

import { useCallback, useMemo } from 'react';
import { ViewerBookmarkEmptyState, type BookmarkEmptyChoice } from './ViewerBookmarkEmptyState';
import { ViewerBookmarkSplit } from './ViewerBookmarkSplit';
import { buildImageBookmarkEntries, type BookmarkEntry } from './bookmarkEntry';
import { bookmarkAddChoices, resolveCurrentPageBookmarkId } from './bookmarkCurrent';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { ViewerDirection } from '../../../types/viewer';
import type { PageAnnotationMap } from '../../../hooks/viewer/usePageAnnotations';

interface Props {
  contentId: number;
  bookmarks: ContentDetailBookmark[];
  annotations: PageAnnotationMap;
  /** 表示中のページ（見開きなら 2 ページ） */
  currentPages: number[];
  direction: ViewerDirection;
  onGoto: (page: number) => void;
  onEdit: (bm: ContentDetailBookmark) => void;
  onDelete: (bookmarkId: number) => Promise<void> | void;
  /** 0 件の空状態から今のページを足す */
  onAdd: (page: number) => Promise<unknown>;
  onClose: () => void;
}

const DESCRIPTION = '気に入ったページを残しておくと、ここから一覧で選んで戻れます。';

/** 画像ビューアーのブックマーク一覧ボディ（0 件 = 空状態 / 1 件以上 = 一覧 + 詳細ペイン）。 */
export function ViewerBookmarkListBody({
  contentId,
  bookmarks,
  annotations,
  currentPages,
  direction,
  onGoto,
  onEdit,
  onDelete,
  onAdd,
  onClose
}: Props) {
  const entries = useMemo(
    () => buildImageBookmarkEntries(contentId, bookmarks, annotations),
    [contentId, bookmarks, annotations]
  );
  const currentId = useMemo(
    () => resolveCurrentPageBookmarkId(entries, currentPages),
    [entries, currentPages]
  );
  const handleGoto = useCallback(
    (entry: BookmarkEntry) => {
      onGoto(entry.position);
      onClose();
    },
    [onGoto, onClose]
  );

  if (entries.length === 0) {
    const choices: BookmarkEmptyChoice[] = bookmarkAddChoices(currentPages, direction).map((c) => ({
      label: c.label,
      run: async () => {
        await Promise.all(c.pages.map((page) => onAdd(page)));
      }
    }));
    // 見開きは「p.N」2 つを横並び、「両方」を下の行へ
    const choiceRows = choices.length > 1 ? [choices.slice(0, -1), choices.slice(-1)] : [choices];
    return <ViewerBookmarkEmptyState description={DESCRIPTION} choiceRows={choiceRows} />;
  }

  return (
    <ViewerBookmarkSplit
      entries={entries}
      currentId={currentId}
      orderLabel='ページ順'
      onGoto={handleGoto}
      onEdit={onEdit}
      onDelete={onDelete}
    />
  );
}

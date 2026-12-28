import { useCallback, useMemo } from 'react';
import { ViewerThumbnailItem } from '../ViewerThumbnailItem';
import { ViewerThumbnailVirtuosoGrid, type ThumbSize } from './ViewerThumbnailVirtuosoGrid';
import type { ContentDetailBookmark } from '../../../types/ui';

type ThumbFit = 'cover' | 'contain';

interface Props {
  contentId: number;
  totalPages: number;
  currentPages: readonly number[];
  onGoto: (page: number) => void;
  onClose: () => void;
  bookmarks?: ContentDetailBookmark[];
  thumbFit?: ThumbFit;
  thumbSize?: ThumbSize;
}

/** サムネイルグリッド（VirtuosoGrid）。ViewerListModal のページタブ内容として使用。 */
export function ViewerThumbnailGrid({
  contentId,
  totalPages,
  currentPages,
  onGoto,
  onClose,
  bookmarks = [],
  thumbFit = 'cover',
  thumbSize = 'md'
}: Props) {
  const bookmarkSet = useMemo(() => new Set(bookmarks.map((b) => b.positionStart)), [bookmarks]);

  const itemContent = useCallback(
    (page: number) => (
      <ViewerThumbnailItem
        page={page}
        contentId={contentId}
        isCurrent={currentPages.includes(page)}
        hasBookmark={bookmarkSet.has(page)}
        thumbFit={thumbFit}
        onGoto={onGoto}
        onClose={onClose}
      />
    ),
    [contentId, currentPages, bookmarkSet, thumbFit, onGoto, onClose]
  );

  return (
    <ViewerThumbnailVirtuosoGrid
      totalPages={totalPages}
      initialPage={currentPages[0] ?? 1}
      thumbSize={thumbSize}
      itemContent={itemContent}
    />
  );
}

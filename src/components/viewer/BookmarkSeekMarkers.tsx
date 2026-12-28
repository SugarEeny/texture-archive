import type { ContentDetailBookmark } from '../../types/ui';

interface Props {
  bookmarks: ContentDetailBookmark[];
  duration: number;
}

/**
 * シークバー上のしおり位置マーカー（点=細い線 / 範囲=帯）。動画・音声で共用する。
 * 区間リピートの帯（ViewerLoopSeekOverlay）は高さ 12px で、こちらの 8px より太い。
 */
export function BookmarkSeekMarkers({ bookmarks, duration }: Props) {
  if (!duration) return null;
  return (
    <div className='pointer-events-none absolute inset-x-0 top-1/2 h-2 -translate-y-1/2'>
      {bookmarks.map((bm) => {
        const left = Math.min(100, (bm.positionStart / 1000 / duration) * 100);
        const width =
          bm.positionEnd != null
            ? Math.max(0.5, ((bm.positionEnd - bm.positionStart) / 1000 / duration) * 100)
            : 0;
        return (
          <span
            key={bm.id}
            title={bm.comment ?? undefined}
            className='absolute top-0 h-full rounded-sm bg-primary'
            style={{ left: `${left}%`, width: width ? `${width}%` : '2px' }}
          />
        );
      })}
    </div>
  );
}

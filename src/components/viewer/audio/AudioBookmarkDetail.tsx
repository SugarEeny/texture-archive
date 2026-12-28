import { AudioLines, Bookmark, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StarRating } from '@/components/ui/star-rating';
import { Tag } from '../../common/Tag';
import { AudioBookmarkDetailActions } from './AudioBookmarkDetailActions';
import { AudioTrackRangeBar } from './AudioTrackRangeBar';
import { formatRangeLength, type BookmarkEntry } from '../list/bookmarkEntry';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { SheetGrabHandlers } from '../list/ViewerBookmarkSheet';

interface Props {
  entry: BookmarkEntry;
  layout: 'pane' | 'sheet';
  /** 今のトラックの再生位置（別トラック / 他作品なら null） */
  playheadMs: number | null;
  current: boolean;
  canLoop: boolean;
  onPlay: (entry: BookmarkEntry) => void;
  onLoop: (entry: BookmarkEntry) => void;
  onEdit: (bookmark: ContentDetailBookmark) => void;
  onDelete: (bookmarkId: number) => void;
  /** sheet: 滑らせて閉じる */
  onClose?: () => void;
  /** すぐ閉じる（pane では no-op） */
  closeSheet: () => void;
  grabHandlers?: SheetGrabHandlers;
}

const WHOLE_TRACK_NOTE = 'この曲そのものへの印です。時刻や区間は持ちません。';

const stopPropagation = (e: React.PointerEvent) => e.stopPropagation();

/** 選んだ音声しおりの詳細（時刻・範囲ミニバー・評価・タグ・コメント全文・操作）。ペインとシートで共用。 */
export function AudioBookmarkDetail({
  entry,
  layout,
  playheadMs,
  current,
  canLoop,
  onPlay,
  onLoop,
  onEdit,
  onDelete,
  onClose,
  closeSheet,
  grabHandlers
}: Props) {
  const sheet = layout === 'sheet';
  const trackTitle = entry.track?.title ?? '';
  const length =
    entry.isRange && entry.positionEnd != null
      ? formatRangeLength(entry.positionEnd - entry.position)
      : null;
  const whole = entry.isWholeTrack;
  const label = whole ? (
    <Bookmark aria-label={entry.label} role='img' className='size-5 shrink-0' />
  ) : (
    entry.detailLabel
  );
  const bar = whole ? null : (
    <AudioTrackRangeBar
      startMs={entry.position}
      endMs={entry.positionEnd}
      durationMs={entry.track?.durationMs ?? null}
      playheadMs={playheadMs}
      trackTitle={trackTitle}
    />
  );
  const meta = (
    <div className='flex flex-col gap-2'>
      {(entry.score != null || entry.tags.length > 0) && (
        <div className='flex flex-wrap items-center gap-2'>
          {entry.score != null && <StarRating rating={entry.score} readOnly size={14} />}
          {entry.tags.map((t) => (
            <Tag key={t.id}>{t.title}</Tag>
          ))}
        </div>
      )}
      {whole && <p className='text-xs text-muted-foreground'>{WHOLE_TRACK_NOTE}</p>}
      {entry.comment && (
        <p className='text-sm leading-relaxed break-words whitespace-pre-wrap'>{entry.comment}</p>
      )}
    </div>
  );
  const actions = (
    <AudioBookmarkDetailActions
      entry={entry}
      layout={layout}
      canLoop={canLoop}
      onPlay={onPlay}
      onLoop={onLoop}
      onEdit={onEdit}
      onDelete={onDelete}
      onClose={onClose}
      closeSheet={closeSheet}
    />
  );

  if (sheet) {
    return (
      <div className='flex flex-col gap-3'>
        <div
          data-testid='bookmark-sheet-grab'
          className='-mx-4 -mt-2 flex touch-none flex-col gap-3 px-4 pt-2 select-none'
          {...grabHandlers}
        >
          <div aria-hidden className='mx-auto h-1 w-9 rounded-full bg-border' />
          <div className='flex items-start gap-3'>
            <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
              <span className='truncate text-xs text-muted-foreground'>{trackTitle}</span>
              <div className='flex items-center gap-2'>
                <span className='text-base font-semibold tabular-nums'>{label}</span>
                {current && (
                  <span className='inline-flex items-center gap-1 text-[11px] font-semibold text-primary'>
                    <AudioLines className='size-3.5' aria-hidden />
                    再生中
                  </span>
                )}
              </div>
              {length && <span className='text-xs text-muted-foreground'>{length}</span>}
            </div>
            <Button
              type='button'
              variant='ghost'
              size='icon'
              aria-label='閉じる'
              onClick={onClose}
              onPointerDown={stopPropagation}
            >
              <X />
            </Button>
          </div>
        </div>
        {bar}
        {meta}
        {actions}
      </div>
    );
  }
  return (
    <div className='flex h-full flex-col gap-4 overflow-y-auto p-6'>
      <p className='text-[11px] leading-3.5 font-bold tracking-widest text-muted-foreground'>
        選択中のブックマーク
      </p>
      <div className='flex flex-col gap-1'>
        <span className='truncate text-xs text-muted-foreground'>{trackTitle}</span>
        <div className='flex flex-wrap items-baseline gap-x-3'>
          <span className='text-xl font-bold tabular-nums'>{label}</span>
          {length && <span className='text-xs text-muted-foreground'>{length}</span>}
        </div>
      </div>
      {bar}
      {meta}
      <div className='mt-auto'>{actions}</div>
    </div>
  );
}

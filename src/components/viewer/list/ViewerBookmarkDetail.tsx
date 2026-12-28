import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StarRating } from '@/components/ui/star-rating';
import { cn } from '@/lib/utils';
import { Tag } from '../../common/Tag';
import { ViewerThumbImage } from '../ViewerThumbImage';
import { ViewerBookmarkDetailActions } from './ViewerBookmarkDetailActions';
import { formatRangeLength, type BookmarkEntry } from './bookmarkEntry';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { useBottomSheetDrag } from '../../../hooks/useBottomSheetDrag';

type GrabHandlers = ReturnType<typeof useBottomSheetDrag>['grabHandlers'];

interface Props {
  entry: BookmarkEntry;
  /** pane = 右ペイン（大サムネ最大 220px） / sheet = SP のシート（88px サムネ + 見出し横並び） */
  layout: 'pane' | 'sheet';
  onGoto: (entry: BookmarkEntry) => void;
  onEdit: (bookmark: ContentDetailBookmark) => void;
  onDelete: (bookmarkId: number) => void;
  onLoop?: (entry: BookmarkEntry) => void;
  /** sheet のとき閉じるボタンに使う */
  onClose?: () => void;
  /** sheet のとき掴み棒 + 見出しの段に付ける（下スワイプで閉じる） */
  grabHandlers?: GrabHandlers;
}

const stopPropagation = (e: React.PointerEvent) => e.stopPropagation();

/** 選んだブックマークの詳細（大サムネ・評価・タグ・コメント全文・操作）。ペインとシートで共用。 */
export function ViewerBookmarkDetail({
  entry,
  layout,
  onGoto,
  onEdit,
  onDelete,
  onLoop,
  onClose,
  grabHandlers
}: Props) {
  const sheet = layout === 'sheet';
  const thumb = (
    <ViewerThumbImage
      src={entry.thumbUrl}
      alt={entry.label}
      className={cn(
        'shrink-0 overflow-hidden border border-border bg-muted',
        sheet ? 'size-22 rounded-lg' : 'aspect-square w-full max-w-55 rounded-lg'
      )}
      imgClassName='size-full object-contain'
      spinnerSize={20}
      spinnerClassName='text-muted-foreground'
    />
  );
  const heading = (
    <div className='flex min-w-0 flex-col gap-2'>
      <div className='flex items-center gap-3'>
        <span className='text-base font-semibold tabular-nums'>{entry.detailLabel}</span>
        {entry.score != null && <StarRating rating={entry.score} readOnly size={12} />}
      </div>
      {entry.isRange && entry.positionEnd != null && (
        <span className='text-xs text-muted-foreground'>
          {formatRangeLength(entry.positionEnd - entry.position)}
        </span>
      )}
      {entry.tags.length > 0 && (
        <div className='flex flex-wrap gap-1'>
          {entry.tags.map((t) => (
            <Tag key={t.id}>{t.title}</Tag>
          ))}
        </div>
      )}
    </div>
  );
  const comment = entry.comment ? (
    <p className='text-sm leading-relaxed break-words whitespace-pre-wrap'>{entry.comment}</p>
  ) : null;
  const actions = (
    <ViewerBookmarkDetailActions
      entry={entry}
      layout={layout}
      onGoto={onGoto}
      onEdit={onEdit}
      onDelete={onDelete}
      onLoop={onLoop}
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
            {thumb}
            <div className='min-w-0 flex-1'>{heading}</div>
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
        {comment}
        {actions}
      </div>
    );
  }
  return (
    <div className='flex h-full flex-col gap-4 overflow-y-auto p-6'>
      <p className='text-[11px] leading-3.5 font-bold tracking-widest text-muted-foreground'>
        選択中のブックマーク
      </p>
      {thumb}
      {heading}
      {comment}
      <div className='mt-auto'>{actions}</div>
    </div>
  );
}

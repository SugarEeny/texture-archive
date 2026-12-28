import { memo } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronRight, GripVertical, ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ViewerThumbImage } from '../viewer/ViewerThumbImage';
import { KIND_ICON, MARKER_ICON, MARKER_LABEL } from './bookmarkListKindMeta';
import type { BookmarkListEntry } from './bookmarkListEntry';

interface Props {
  entry: BookmarkListEntry;
  selected: boolean;
  /** 並べ替えできるか。false（絞り込み中など）は把手を無効表示にする */
  sortable: boolean;
  /** 他人のリスト（閲覧専用）。把手を出さず、並べ替えの対象にもしない */
  readOnly?: boolean;
  /** 行を選ぶ（詳細に出す / SP ではシートを開く）。安定した参照を渡す */
  onSelect: (id: number) => void;
}

/** 40px のサムネ + 左下の種類の印。欠番は破線の枠とアイコン */
function RowThumb({ entry }: { entry: BookmarkListEntry }) {
  const KindIcon = KIND_ICON[entry.kind];
  return (
    <span className='relative size-10 shrink-0'>
      {entry.thumbUrl ? (
        <ViewerThumbImage
          src={entry.thumbUrl}
          alt=''
          loading='lazy'
          className='size-10 overflow-hidden rounded-sm border border-border bg-muted'
          imgClassName='size-full object-contain'
          spinnerSize={16}
          spinnerClassName='text-muted-foreground'
        />
      ) : (
        <span className='flex size-10 items-center justify-center rounded-sm border border-dashed border-border-strong text-muted-foreground'>
          <ImageOff className='size-4' aria-hidden />
        </span>
      )}
      <span
        aria-hidden
        data-testid='bookmark-list-kind-chip'
        className='absolute bottom-0.5 left-0.5 flex size-3.5 items-center justify-center rounded-sm bg-on-art-scrim text-on-art-fg'
      >
        <KindIcon className='size-2.25' />
      </span>
    </span>
  );
}

/**
 * ブックマークリストの 1 行（PC 56px / SP 60px）。把手（並べ替え）と選択ボタンを兄弟に置く
 * （button の入れ子を作らない）。memo 化: 並べ替え中の transform は useSortable の context で届く。
 * 欠番（unavailable）は題と本文を muted にするだけで、外す操作は詳細に残す。
 */
export const BookmarkListRow = memo(function BookmarkListRow({
  entry,
  selected,
  sortable,
  readOnly = false,
  onSelect
}: Props) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging
  } = useSortable({ id: entry.id, disabled: !sortable || readOnly });
  const MarkerIcon = MARKER_ICON[entry.marker];
  const missing = entry.unavailable != null;

  return (
    <li
      ref={setNodeRef}
      data-bookmark-id={entry.id}
      data-selected={selected || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex h-14 items-center gap-2 border-b border-border pr-3 pl-1 @max-3xl:h-15',
        selected ? 'bg-primary-soft' : 'hover:bg-accent',
        isDragging && 'relative z-10 bg-card opacity-80 shadow-lg'
      )}
    >
      {readOnly ? (
        <span aria-hidden className='w-2 shrink-0' />
      ) : (
        <button
          ref={setActivatorNodeRef}
          type='button'
          aria-label='ドラッグして並べ替え'
          disabled={!sortable}
          className='flex size-7 shrink-0 touch-none items-center justify-center rounded-sm text-muted-foreground outline-none enabled:cursor-grab focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-30'
          {...attributes}
          {...(sortable ? listeners : undefined)}
        >
          <GripVertical className='size-4' />
        </button>
      )}
      <button
        type='button'
        aria-pressed={selected}
        aria-label={`${[entry.title, entry.position].filter(Boolean).join(' ')} を選ぶ`}
        onClick={() => onSelect(entry.id)}
        className='flex h-full min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'
      >
        <RowThumb entry={entry} />
        <span className='flex min-w-0 flex-1 flex-col'>
          <span
            className={cn(
              'truncate text-sm font-semibold',
              missing ? 'font-medium text-muted-foreground' : selected && 'text-primary'
            )}
          >
            {entry.title}
          </span>
          <span className='flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground'>
            <MarkerIcon aria-label={MARKER_LABEL[entry.marker]} role='img' className='size-3' />
            {entry.position && (
              <b
                className={cn(
                  'shrink-0 whitespace-nowrap font-semibold tabular-nums',
                  !missing && 'text-foreground'
                )}
              >
                {entry.position}
              </b>
            )}
            {entry.comment && <span className='truncate'>· {entry.comment}</span>}
          </span>
        </span>
        <ChevronRight
          aria-hidden
          className='hidden size-4 shrink-0 text-muted-foreground @max-3xl:block'
        />
      </button>
    </li>
  );
});

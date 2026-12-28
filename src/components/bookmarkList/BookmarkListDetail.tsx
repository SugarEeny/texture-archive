import { Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ViewerThumbImage } from '../viewer/ViewerThumbImage';
import type { SheetGrabHandlers } from '../viewer/list/ViewerBookmarkSheet';
import { KIND_LABEL, type BookmarkListEntry } from './bookmarkListEntry';
import { MARKER_LABEL } from './bookmarkListKindMeta';

interface Props {
  entry: BookmarkListEntry;
  /** 一覧の中の順番（1 始まり）と、表示中の件数。「3 / 18」の見出しに使う */
  index: number;
  total: number;
  /** pane = 右ペイン（大サムネ最大 220px） / sheet = SP のシート（88px サムネ + 見出し横並び） */
  layout: 'pane' | 'sheet';
  /** ビューアーの該当位置へ移動する（欠番では押せない） */
  onGoto: (entry: BookmarkListEntry) => void;
  /** 省略すると「リストから外す」を出さない（他人のリストは閲覧専用） */
  onRemove?: (entry: BookmarkListEntry) => void;
  /** 他人のリストのとき所有者名。コメントのラベルを「コメント · 名前」にし、移動を outline にする */
  commentOwner?: string;
  /** sheet のとき閉じるボタンに使う */
  onClose?: () => void;
  /** sheet のとき掴み棒 + 見出しの段に付ける（下スワイプで閉じる） */
  grabHandlers?: SheetGrabHandlers;
}

const stopPropagation = (e: React.PointerEvent) => e.stopPropagation();

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className='flex flex-col gap-1'>
      <dt className='text-[11px] font-bold tracking-widest text-muted-foreground'>{label}</dt>
      <dd className='text-sm leading-relaxed break-words whitespace-pre-wrap'>{children}</dd>
    </div>
  );
}

/** 選んだ項目の詳細（大きいサムネ・位置・長さ・コメント全文・操作）。ペインとシートで共用 */
export function BookmarkListDetail({
  entry,
  index,
  total,
  layout,
  onGoto,
  onRemove,
  commentOwner,
  onClose,
  grabHandlers
}: Props) {
  const sheet = layout === 'sheet';
  const missing = entry.unavailable != null;
  const fileName = entry.trackTitle ?? entry.item.fileName;
  const thumb = entry.thumbUrl ? (
    <ViewerThumbImage
      src={entry.thumbUrl}
      alt={entry.title}
      className={cn(
        'shrink-0 overflow-hidden border border-border bg-muted',
        sheet ? 'size-22 rounded-lg' : 'aspect-square w-full max-w-55 rounded-lg'
      )}
      imgClassName='size-full object-contain'
      spinnerSize={20}
      spinnerClassName='text-muted-foreground'
    />
  ) : null;
  const heading = (
    <div className='flex min-w-0 flex-col gap-2'>
      <p className='text-[11px] font-bold tracking-widest text-muted-foreground tabular-nums'>
        {index} / {total}
      </p>
      <h2 className={cn('text-base font-semibold', missing && 'text-muted-foreground')}>
        {entry.title}
      </h2>
      <div className='flex flex-wrap items-center gap-2 text-xs text-muted-foreground'>
        <span className='rounded-full bg-muted px-2 py-0.5'>{MARKER_LABEL[entry.marker]}</span>
        <span className='rounded-full bg-muted px-2 py-0.5'>{KIND_LABEL[entry.kind]}</span>
        {fileName && <span className='truncate'>{fileName}</span>}
      </div>
    </div>
  );
  const body = (
    <dl className='flex flex-col gap-3'>
      {entry.position && (
        <Field label='位置'>
          <span className='font-semibold tabular-nums'>{entry.position}</span>
          {entry.lengthLabel && (
            <span className='ml-3 text-xs text-muted-foreground'>長さ {entry.lengthLabel}</span>
          )}
        </Field>
      )}
      {!entry.position && entry.lengthLabel && (
        <Field label='長さ'>
          <span className='tabular-nums'>{entry.lengthLabel}</span>
        </Field>
      )}
      {entry.comment && (
        <Field label={commentOwner ? `コメント · ${commentOwner}` : 'コメント'}>
          {entry.comment}
        </Field>
      )}
      {entry.excerpt && <Field label='本文の抜粋'>{entry.excerpt}</Field>}
    </dl>
  );
  const actions = (
    <div className={cn('flex gap-2', sheet ? 'flex-col' : 'flex-wrap items-center')}>
      <Button
        type='button'
        variant={commentOwner ? 'outline' : 'default'}
        className={sheet ? 'h-11 w-full' : 'h-9'}
        disabled={missing}
        onClick={() => onGoto(entry)}
      >
        移動
      </Button>
      {onRemove && (
        <Button
          type='button'
          variant='ghost'
          className={cn(
            'text-destructive hover:bg-destructive/10 hover:text-destructive',
            sheet ? 'h-11 w-full' : 'ml-auto h-9'
          )}
          onClick={() => onRemove(entry)}
        >
          <Trash2 />
          リストから外す
        </Button>
      )}
    </div>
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
        {body}
        {actions}
      </div>
    );
  }
  return (
    <div className='flex h-full flex-col gap-4 overflow-y-auto p-6'>
      {thumb}
      {heading}
      {body}
      <div className='mt-auto'>{actions}</div>
    </div>
  );
}

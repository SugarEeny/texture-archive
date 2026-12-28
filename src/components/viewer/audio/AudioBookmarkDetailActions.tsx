import { Pencil, Play, Repeat, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { BookmarkEntry } from '../list/bookmarkEntry';
import { BookmarkListAddButton } from '../../bookmarkList/BookmarkListAddButton';

interface Props {
  entry: BookmarkEntry;
  layout: 'pane' | 'sheet';
  canLoop: boolean;
  onPlay: (entry: BookmarkEntry) => void;
  onLoop: (entry: BookmarkEntry) => void;
  onEdit: (bookmark: ContentDetailBookmark) => void;
  /** 確認ダイアログは挟まない */
  onDelete: (bookmarkId: number) => void;
  /** sheet のとき滑らせて閉じる（再生 / ループの前） */
  onClose?: () => void;
  /** すぐ閉じる（編集モーダルを出す前）。pane では no-op */
  closeSheet: () => void;
}

const DESTRUCTIVE = 'text-destructive hover:bg-destructive/10 hover:text-destructive';

/** 音声しおり詳細の操作。再生（主）・ループ再生・リストに追加・編集・削除。 */
export function AudioBookmarkDetailActions({
  entry,
  layout,
  canLoop,
  onPlay,
  onLoop,
  onEdit,
  onDelete,
  onClose,
  closeSheet
}: Props) {
  const sheet = layout === 'sheet';
  const h = sheet ? 'h-11 text-sm' : 'h-9';
  const play = () => {
    onClose?.();
    onPlay(entry);
  };
  const loop = () => {
    onClose?.();
    onLoop(entry);
  };
  const edit = () => {
    closeSheet();
    onEdit(entry.bookmark);
  };
  const remove = () => onDelete(entry.id);
  const playBtn = (
    <Button type='button' className={cn(h, sheet && 'w-full')} onClick={play}>
      <Play />
      {sheet && entry.isWholeTrack ? '頭から再生' : entry.gotoLabel}
    </Button>
  );
  const loopBtn = canLoop && (
    <Button
      type='button'
      variant='outline'
      className={cn(h, 'text-primary', sheet && 'flex-1')}
      onClick={loop}
    >
      <Repeat />
      ループ再生
    </Button>
  );

  if (sheet) {
    return (
      <div className='flex flex-col gap-2'>
        {playBtn}
        <BookmarkListAddButton bookmarkId={entry.id} className={cn(h, 'w-full')} />
        <div className='flex gap-2'>
          {loopBtn}
          <Button type='button' variant='outline' className={cn(h, 'flex-1')} onClick={edit}>
            <Pencil />
            編集
          </Button>
          <Button
            type='button'
            variant='ghost'
            className={cn(h, 'flex-1', DESTRUCTIVE)}
            onClick={remove}
          >
            <Trash2 />
            削除
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className='flex flex-wrap items-center gap-2'>
      {playBtn}
      {loopBtn}
      <BookmarkListAddButton bookmarkId={entry.id} className={h} />
      <div className='ml-auto flex items-center gap-1'>
        <Button type='button' variant='ghost' size='icon' aria-label='編集' onClick={edit}>
          <Pencil />
        </Button>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label='削除'
          className={DESTRUCTIVE}
          onClick={remove}
        >
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}

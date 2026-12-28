import { Pencil, Repeat, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { BookmarkEntry } from './bookmarkEntry';
import { BookmarkListAddButton } from '../../bookmarkList/BookmarkListAddButton';

interface Props {
  entry: BookmarkEntry;
  /** pane = 横並び（PC） / sheet = 44px・全幅の主ボタン + 編集 / 削除を半分ずつ（SP） */
  layout: 'pane' | 'sheet';
  onGoto: (entry: BookmarkEntry) => void;
  onEdit: (bookmark: ContentDetailBookmark) => void;
  /** 確認ダイアログは挟まない */
  onDelete: (bookmarkId: number) => void;
  /** 渡されたときだけ、範囲のしおりに「ループ再生」を出す（動画） */
  onLoop?: (entry: BookmarkEntry) => void;
}

/** 詳細（ペイン / シート）の操作。移動（主）・ループ再生・編集・リストに追加・削除。 */
export function ViewerBookmarkDetailActions({
  entry,
  layout,
  onGoto,
  onEdit,
  onDelete,
  onLoop
}: Props) {
  const sheet = layout === 'sheet';
  const size = sheet ? 'h-11 text-sm' : 'h-9';
  const showLoop = entry.isRange && onLoop != null;
  const edit = (
    <Button
      type='button'
      variant='outline'
      className={cn(size, sheet && 'flex-1')}
      onClick={() => onEdit(entry.bookmark)}
    >
      <Pencil />
      編集
    </Button>
  );
  const remove = (
    <Button
      type='button'
      variant='ghost'
      className={cn(
        size,
        'text-destructive hover:bg-destructive/10 hover:text-destructive',
        sheet ? 'flex-1' : 'ml-auto'
      )}
      onClick={() => onDelete(entry.id)}
    >
      <Trash2 />
      削除
    </Button>
  );
  const goto = (
    <Button type='button' className={cn(size, sheet && 'w-full')} onClick={() => onGoto(entry)}>
      {entry.gotoLabel}
    </Button>
  );
  const loop = showLoop && (
    <Button
      type='button'
      variant='outline'
      className={cn(size, 'text-primary', sheet && 'w-full')}
      onClick={() => onLoop(entry)}
    >
      <Repeat />
      ループ再生
    </Button>
  );

  const addToList = (
    <BookmarkListAddButton bookmarkId={entry.id} className={cn(size, sheet && 'w-full')} />
  );

  if (sheet) {
    return (
      <div className='flex flex-col gap-2'>
        {goto}
        {loop}
        {addToList}
        <div className='flex gap-2'>
          {edit}
          {remove}
        </div>
      </div>
    );
  }
  return (
    <div className='flex flex-wrap items-center gap-2'>
      {goto}
      {loop}
      {edit}
      {addToList}
      {remove}
    </div>
  );
}

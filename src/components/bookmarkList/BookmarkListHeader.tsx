import { createElement } from 'react';
import { Eye, Globe, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Tag } from '../common/Tag';
import { updateBookmarkList } from '../../utils/bookmarkListsStore';
import { getViewIcon } from '../../utils/viewIcons';
import { formatTimePrecise } from '../../utils/formatTime';
import {
  openDeleteBookmarkListDialog,
  openEditBookmarkListDialog
} from '../../utils/bookmarkListDialogStore';
import { KIND_LABEL, type BookmarkListKindFilter, type KindCounts } from './bookmarkListEntry';
import { BookmarkListPlaySplit } from './BookmarkListPlaySplit';

interface Props {
  listId: number;
  name: string;
  icon: string;
  counts: KindCounts;
  /** 区間の合計（ms）。0 なら合計を出さない */
  totalMs: number;
  /** いまのチップ。all 以外は並べ替えと種類の選択を無効にする */
  filter: BookmarkListKindFilter;
  /** 自分のリストか（既定 true）。false は閲覧専用で、⋯ を出さず「閲覧のみ」タグを付ける */
  isOwner?: boolean;
  /** 他人のリストの所有者名 */
  ownerName?: string;
  /** 自分のリストを共有中か（「共有中」タグと ⋯ の切り替え） */
  isShared?: boolean;
  /** 年齢制限などで見せていない項目の数 */
  hiddenCount?: number;
  /** 連続再生。**未配線の間は渡さない**（押しても何も起きない） */
  onPlay?: (kind: BookmarkListKindFilter) => void;
}

function Subtitle({
  counts,
  totalMs,
  filter,
  sharedBy,
  hiddenCount = 0
}: Pick<Props, 'counts' | 'totalMs' | 'filter' | 'hiddenCount'> & { sharedBy?: string }) {
  return (
    <p className='text-xs text-muted-foreground'>
      {sharedBy && `${sharedBy} が共有 · `}
      {counts.all} 件
      {totalMs > 0 && (
        <>
          {' · '}
          <span className='@max-3xl:hidden'>区間の</span>合計 {formatTimePrecise(totalMs / 1000)}
        </>
      )}
      {filter !== 'all' && ` · ${KIND_LABEL[filter]}を表示中（${counts[filter]} 件）`}
      {hiddenCount > 0 && (
        <>
          <span className='@max-3xl:hidden'>{' · '}</span>
          <br className='hidden @max-3xl:inline' />
          年齢制限で {hiddenCount} 件を表示していません
        </>
      )}
    </p>
  );
}

/** ブックマークリストページの見出し（アイコン・名前・件数・合計時間・再生・⋯ メニュー） */
export function BookmarkListHeader({
  listId,
  name,
  icon,
  counts,
  totalMs,
  filter,
  isOwner = true,
  ownerName,
  isShared = false,
  hiddenCount,
  onPlay
}: Props) {
  return (
    <header className='flex flex-wrap items-center gap-3 pb-4'>
      <span className='shrink-0 text-muted-foreground'>
        {createElement(getViewIcon(icon), { size: 20 })}
      </span>
      {/* SP 幅では名前の段を 1 行占有させ、再生と ⋯ を次の行へ送る（名前がタグと再生に潰されないように） */}
      <div className='min-w-0 flex-1 @max-3xl:basis-[calc(100%-2rem)]'>
        <div className='flex min-w-0 items-center gap-2'>
          <h1 className='truncate text-xl font-semibold'>{name}</h1>
          {!isOwner && (
            <Tag className='gap-1'>
              <Eye className='size-3' aria-hidden />
              閲覧のみ
            </Tag>
          )}
          {isOwner && isShared && (
            <Tag className='gap-1'>
              <Globe className='size-3' aria-hidden />
              共有中
            </Tag>
          )}
        </div>
        <Subtitle
          counts={counts}
          totalMs={totalMs}
          filter={filter}
          sharedBy={isOwner ? undefined : ownerName}
          hiddenCount={hiddenCount}
        />
      </div>
      {/* 連続再生を配線するまでは、押しても動かないボタンを見せない */}
      {onPlay && <BookmarkListPlaySplit counts={counts} filter={filter} onPlay={onPlay} />}
      {isOwner && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type='button' variant='outline' size='icon' aria-label='その他'>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end'>
            <DropdownMenuItem onSelect={() => openEditBookmarkListDialog(listId)}>
              名前とアイコンを編集
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => void updateBookmarkList(listId, { isShared: !isShared })}
            >
              {isShared ? '共有をやめる' : '共有する'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant='destructive'
              onSelect={() => openDeleteBookmarkListDialog(listId)}
            >
              削除
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </header>
  );
}

import { createElement } from 'react';
import { Globe } from 'lucide-react';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { getViewIcon } from '../../utils/viewIcons';
import { updateBookmarkList } from '../../utils/bookmarkListsStore';
import {
  openEditBookmarkListDialog,
  openDeleteBookmarkListDialog
} from '../../utils/bookmarkListDialogStore';
import { ManagedNavRow } from './ManagedNavRow';
import type { BookmarkListDto } from '../../types/bookmarkList';

interface Props {
  list: BookmarkListDto;
  active: boolean;
  onClick: () => void;
}

/**
 * サイドバーのブックマークリスト 1 行（PlaylistNavItem と同じ型）。
 * 「…」は自分のものだけ。他人の共有リストは閲覧専用で、所有者名を添える。
 * 共有の切り替えはストアを直接叩く（楽観更新と巻き戻しはストアが持つ）。
 * 編集・削除のダイアログは BookmarkListDialogHost が描く。
 */
export function BookmarkListNavItem({ list, active, onClick }: Props) {
  return (
    <ManagedNavRow
      testId='bookmark-list-nav-item'
      name={list.name}
      icon={createElement(getViewIcon(list.icon), { size: 16 })}
      active={active}
      onOpen={onClick}
      trailing={
        <>
          {list.isOwner && list.isShared && (
            <span
              role='img'
              aria-label='共有中'
              title='共有中'
              className='shrink-0 text-muted-foreground/70'
            >
              <Globe size={12} />
            </span>
          )}
          {!list.isOwner && (
            <span className='shrink-0 text-xs text-muted-foreground/70'>{list.ownerName}</span>
          )}
        </>
      }
      menu={
        list.isOwner ? (
          <>
            <DropdownMenuItem onSelect={() => openEditBookmarkListDialog(list.id)}>
              名前とアイコンを編集
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => void updateBookmarkList(list.id, { isShared: !list.isShared })}
            >
              {list.isShared ? '共有をやめる' : '共有する'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant='destructive'
              onSelect={() => openDeleteBookmarkListDialog(list.id)}
            >
              削除
            </DropdownMenuItem>
          </>
        ) : undefined
      }
    />
  );
}

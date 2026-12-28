import { createElement, type ReactNode } from 'react';
import { MoreHorizontal, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu';
import { getViewIcon } from '../../utils/viewIcons';
import type { ContentListMeta } from '../../services/api';

interface Props {
  list: ContentListMeta;
  active: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onToggleShared: () => void;
  onDelete: () => void;
  /** このリスト経由で開いている作品の子アイテム（行の下にぶら下がる） */
  children?: ReactNode;
}

/**
 * サイドバーのマイリスト 1 行。行本体が「開く」、右端の `…` がそれ以外の操作。
 *
 * `…` を出すのは **自分の通常リストだけ**:
 * - お気に入り（isSystem）はリネーム・削除・共有ができない（サーバーも 403 で弾く）
 * - 他ユーザーの共有リストは閲覧専用
 *
 * アイコンは保存されたキー文字列を `getViewIcon` で引く（未知のキーは既定へ倒れる）。
 * お気に入りだけは常に Star 固定で、カード上の★と語彙を揃える。
 * ルックアップしたコンポーネントは createElement で描画する（render 中の
 * コンポーネント生成扱いを避けるため。CustomViewNavItem と同じ書き方）。
 *
 * 子アイテムを預かるときは「すべての作品」と同じく、行と子を1つの面でくくる。
 */
export function ContentListNavItem({
  list,
  active,
  onOpen,
  onEdit,
  onToggleShared,
  onDelete,
  children
}: Props) {
  const canManage = list.isOwner && !list.isSystem;

  return (
    <div
      data-testid='content-list-group'
      className={cn(
        'mx-2 my-0.5 overflow-hidden rounded-xl text-sm transition-colors',
        active
          ? 'bg-primary-soft text-primary font-medium'
          : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
      )}
    >
      <div className='group flex items-center'>
        <button
          type='button'
          onClick={onOpen}
          aria-current={active ? 'page' : undefined}
          className='flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left'
        >
          <span className='shrink-0'>
            {list.isSystem
              ? createElement(Star, { size: 16 })
              : createElement(getViewIcon(list.icon), { size: 16 })}
          </span>
          <span className='truncate'>{list.name}</span>
          {!list.isOwner && (
            <span className='shrink-0 text-xs text-muted-foreground/70'>{list.ownerName}</span>
          )}
        </button>
        {canManage && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`${list.name} の操作`}
              className='shrink-0 rounded-lg px-2 py-2 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100'
            >
              <MoreHorizontal size={16} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem onSelect={onEdit}>名前とアイコンを編集</DropdownMenuItem>
              <DropdownMenuItem onSelect={onToggleShared}>
                {list.isShared ? '共有をやめる' : '共有する'}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant='destructive' onSelect={onDelete}>
                削除
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {children}
    </div>
  );
}

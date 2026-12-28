import { createElement, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu';
import { getViewIcon } from '../../utils/viewIcons';
import type { CustomView } from '../../types/customView';

interface Props {
  view: CustomView;
  active: boolean;
  isFirst: boolean;
  isLast: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
  /** このビュー経由で開いている作品の子アイテム（行の下にぶら下がる） */
  children?: ReactNode;
}

/**
 * サイドバーのカスタムビュー 1 行。行本体が「開く」、右端の `…` がそれ以外の操作。
 *
 * アイコンは保存されたキー文字列を `getViewIcon` で引く（未知のキーは既定へ倒れる）。
 * 子アイテムを預かるときは「すべての作品」と同じく、行と子を1つの面でくくる。
 */
export function CustomViewNavItem({
  view,
  active,
  isFirst,
  isLast,
  onOpen,
  onEdit,
  onDuplicate,
  onMove,
  onDelete,
  children
}: Props) {
  return (
    <div
      data-testid='custom-view-group'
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
          {/* ルックアップしたコンポーネントは createElement で描画する（render 中の
            コンポーネント生成扱いを避けるため。ContentTypePlaceholder と同じ書き方） */}
          <span className='shrink-0'>{createElement(getViewIcon(view.icon), { size: 16 })}</span>
          <span className='truncate'>{view.name}</span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`${view.name} の操作`}
            className='shrink-0 rounded-lg px-2 py-2 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100'
          >
            <MoreHorizontal size={16} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end'>
            <DropdownMenuItem onSelect={onEdit}>ビューを編集</DropdownMenuItem>
            <DropdownMenuItem onSelect={onDuplicate}>複製</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={isFirst} onSelect={() => onMove(-1)}>
              上へ
            </DropdownMenuItem>
            <DropdownMenuItem disabled={isLast} onSelect={() => onMove(1)}>
              下へ
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant='destructive' onSelect={onDelete}>
              削除
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {children}
    </div>
  );
}

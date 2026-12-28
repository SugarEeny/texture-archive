import type { ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent
} from '@/components/ui/dropdown-menu';

interface Props {
  testId: string;
  name: string;
  /** 描画済みのアイコン（lucide を createElement したもの等） */
  icon: ReactNode;
  active: boolean;
  onOpen: () => void;
  /** 名前の右に添える控えめな印（共有中の Globe・所有者名など） */
  trailing?: ReactNode;
  /**
   * `…` メニューの中身（DropdownMenuItem 群）。省略すると `…` ごと出さない
   * （他人の共有リストなど、操作できない行）
   */
  menu?: ReactNode;
}

/**
 * サイドバーの「開く + `…` メニュー」行の骨組み。行本体が「開く」、右端の `…` がそれ以外の操作。
 * プレイリスト / ブックマークリストの行が共有する（見た目はここ 1 か所）。
 *
 * モーダルはメニューの JSX 内に置けない（閉じるとアンマウントされる）ので、
 * 項目の onSelect で親がダイアログストアを開く。
 */
export function ManagedNavRow({ testId, name, icon, active, onOpen, trailing, menu }: Props) {
  return (
    <div
      data-testid={testId}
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
          <span className='shrink-0'>{icon}</span>
          <span className='truncate'>{name}</span>
          {trailing}
        </button>
        {menu && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`${name} の操作`}
              className='shrink-0 rounded-lg px-2 py-2 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100'
            >
              <MoreHorizontal size={16} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>{menu}</DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}

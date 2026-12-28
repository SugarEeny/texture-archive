import { createElement } from 'react';
import { Globe, MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu';
import { getViewIcon } from '../../utils/viewIcons';
import { patchDashboardMeta } from '../../utils/dashboardsStore';
import type { DashboardSummary } from '../../types/dashboard';

interface Props {
  dashboard: DashboardSummary;
  active: boolean;
  onClick: () => void;
  /** 親が編集ダイアログを開く（モーダルはメニューの JSX 内に置けないため） */
  onRename: () => void;
  /** 親が削除確認を開く */
  onDelete: () => void;
}

/**
 * サイドバーのダッシュボード 1 行。行本体が「開く」、右端の `…` がそれ以外の操作。
 * ContentListNavItem / CustomViewNavItem と同じ骨格。
 *
 * `…` を出すのは **自分のものだけ**（他ユーザーの公開ダッシュボードは閲覧専用で、
 * サーバーも 403 で弾く）。他人のものには所有者名を控えめに添える。
 *
 * 公開トグルだけは親を経由せずストアを直接叩く: 楽観更新と巻き戻しは
 * dashboardsStore が持っているので、親に配線しても素通しになるだけ。
 *
 * **公開中の印（Globe）は自分の行にだけ出す**。他人の行はそもそも公開されているから
 * 見えているので印が情報にならず、所有者名のほうが役に立つ。
 *
 * アイコンは保存されたキー文字列を `getViewIcon` で引く（未知のキーは既定へ倒れる）。
 * ルックアップしたコンポーネントは createElement で描画する（render 中の
 * コンポーネント生成扱いを避けるため。CustomViewNavItem と同じ書き方）。
 *
 * `useMenuOutsideShield` の release は不要: あの手製シールドを張るのはカード側
 * （useContentCardActions）だけで、サイドバーのメニューは Radix 標準の modal 制御に
 * 任せている（ContentListNavItem / CustomViewNavItem と同じ）。
 */
export function DashboardNavItem({ dashboard, active, onClick, onRename, onDelete }: Props) {
  const handleTogglePublic = () => {
    void patchDashboardMeta(dashboard.id, { isPublic: !dashboard.isPublic });
  };

  return (
    <div
      data-testid='dashboard-nav-group'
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
          onClick={onClick}
          aria-current={active ? 'page' : undefined}
          className='flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left'
        >
          <span className='shrink-0'>
            {createElement(getViewIcon(dashboard.icon), { size: 16 })}
          </span>
          <span className='truncate'>{dashboard.name}</span>
          {dashboard.isOwner && dashboard.isPublic && (
            <span
              role='img'
              aria-label='公開中'
              title='公開中'
              className='shrink-0 text-muted-foreground/70'
            >
              <Globe size={12} />
            </span>
          )}
          {!dashboard.isOwner && (
            <span className='shrink-0 text-xs text-muted-foreground/70'>{dashboard.ownerName}</span>
          )}
        </button>
        {dashboard.isOwner && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`${dashboard.name} の操作`}
              className='shrink-0 rounded-lg px-2 py-2 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100'
            >
              <MoreHorizontal size={16} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem onSelect={onRename}>名前を変更</DropdownMenuItem>
              <DropdownMenuItem onSelect={handleTogglePublic}>
                {dashboard.isPublic ? '公開をやめる' : '公開する'}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant='destructive' onSelect={onDelete}>
                削除
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}

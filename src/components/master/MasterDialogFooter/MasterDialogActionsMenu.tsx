import { MoreHorizontal, Trash2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import type { MasterDialogActions, MasterDialogDelete } from './types';

interface Props {
  actions: Pick<MasterDialogActions, 'menu' | 'delete'>;
}

/**
 * 実行できない項目（削除・menu 項目で共通）。Radix の `disabled` は使わない（disabled だとキーボードで
 * 項目に止まれず、理由が読み上げられない）。`aria-disabled` + `preventDefault` で「選べるが何も
 * 起きず、メニューも閉じない」状態にし、理由を項目の中の 2 行目に出す。
 * 淡色にするのはアイコンとラベルだけ。理由の文まで薄くすると読めなくなる
 */
function BlockedItem({
  icon: Icon,
  label,
  reason,
  destructive = false
}: {
  icon?: LucideIcon;
  label: string;
  reason: string;
  destructive?: boolean;
}) {
  return (
    <DropdownMenuItem
      variant={destructive ? 'destructive' : 'default'}
      aria-disabled='true'
      onSelect={(e) => e.preventDefault()}
      className='cursor-not-allowed items-start'
    >
      {Icon && <Icon aria-hidden='true' className='mt-0.5 opacity-45' />}
      <span className='flex flex-col gap-0.5'>
        <span className='opacity-45'>{label}</span>
        <span className='text-xs text-muted-foreground'>{reason}</span>
      </span>
    </DropdownMenuItem>
  );
}

function DeleteItem({ onDelete, disabledReason }: MasterDialogDelete) {
  if (disabledReason !== undefined) {
    return <BlockedItem icon={Trash2} label='削除' reason={disabledReason} destructive />;
  }
  return (
    <DropdownMenuItem variant='destructive' onSelect={onDelete}>
      <Trash2 aria-hidden='true' />
      削除
    </DropdownMenuItem>
  );
}

/**
 * マスタの編集ダイアログのフッター左に置く「⋯」。`menu` の操作を並べ、`delete` があれば
 * 区切り線の下に destructive で出す（`menu` が空なら区切り線は出さない）。
 *
 * メニュー本体は UnifiedModal の backdrop（z-[60]）・カード（z-[70]）より手前の `z-[80]` で開く。
 * 既定の z-50 だと背後に開いて見えず、次のクリックが backdrop に当たってダイアログごと閉じる。
 * フッターは form の中なので、トリガーは type=button（Radix が付ける）のまま送信させない。
 */
export function MasterDialogActionsMenu({ actions }: Props) {
  const { menu = [], delete: del } = actions;
  if (menu.length === 0 && !del) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type='button' variant='ghost' size='icon' aria-label='その他の操作'>
          <MoreHorizontal size={16} aria-hidden='true' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start' side='top' className='z-[80]'>
        {menu.map((item) =>
          item.disabledReason !== undefined ? (
            <BlockedItem
              key={item.label}
              icon={item.icon}
              label={item.label}
              reason={item.disabledReason}
            />
          ) : (
            <DropdownMenuItem key={item.label} onSelect={item.onSelect}>
              {item.icon && <item.icon aria-hidden='true' />}
              {item.label}
            </DropdownMenuItem>
          )
        )}
        {menu.length > 0 && del && <DropdownMenuSeparator />}
        {del && <DeleteItem {...del} />}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

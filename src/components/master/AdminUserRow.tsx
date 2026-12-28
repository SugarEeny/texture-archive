import { memo } from 'react';
import { Badge } from '@/components/ui/badge';
import { ItemTitle, ItemDescription } from '@/components/ui/item';
import { MasterItem } from '@/components/master/MasterItem';
import type { ManagedUser } from '@/services/api';

interface Props {
  user: ManagedUser;
  /** 操作中の本人。（自分）の印を出す。自分自身の削除不可はダイアログ側（ページの deleteReason）が扱う */
  isSelf: boolean;
  /** 行を押したとき（編集ダイアログを開く）。参照が安定していれば memo が効く（`openEdit` をそのまま渡してよい） */
  onOpen: (user: ManagedUser) => void;
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('ja-JP');

/**
 * ユーザー管理の 1 行。行そのものが 1 つのボタンで、押すと編集ダイアログが開く。
 * 視聴制限・有効化/無効化・削除はダイアログの「⋯」の中（ページが組み立てる）。
 */
function AdminUserRowInner({ user, isSelf, onOpen }: Props) {
  const disabled = user.disabledAt !== null;
  // 許可行が0件 = 制限なし
  const restricted = user.maturityAllows.length > 0;

  return (
    <MasterItem onOpen={() => onOpen(user)}>
      <ItemTitle className={disabled ? 'text-muted-foreground line-through' : undefined}>
        {user.username}
        {isSelf && <span className='ml-1.5 text-xs text-muted-foreground'>（自分）</span>}
      </ItemTitle>
      <ItemDescription>
        <Badge variant={user.role === 'admin' ? 'default' : 'secondary'} className='font-normal'>
          {user.role === 'admin' ? '管理者' : '一般'}
        </Badge>{' '}
        {disabled && (
          <Badge variant='outline' className='font-normal'>
            無効
          </Badge>
        )}{' '}
        {restricted && (
          <Badge variant='outline' className='font-normal'>
            視聴制限
          </Badge>
        )}{' '}
        {formatDate(user.createdAt)} 作成
      </ItemDescription>
    </MasterItem>
  );
}

export const AdminUserRow = memo(AdminUserRowInner);

import { useState } from 'react';
import { ShieldAlert, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterItemList } from '@/components/master/MasterItemList';
import { AdminUserRow } from '@/components/master/AdminUserRow';
import { UserFormDialog } from '@/components/master/UserFormDialog';
import { UserRestrictionDialog } from '@/components/master/UserRestrictionDialog';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { useUsers } from '@/hooks/useUsers';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { useAuth } from '@/contexts/AuthContext';
import type { ManagedUser, CreateUserInput, UpdateUserInput } from '@/services/api';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { includesMatch } from '@/utils/kanaMatch';

const SELF_DELETE_REASON = '自分自身は削除できません';
const SELF_DISABLE_REASON = '自分自身は無効化できません';

export default function AdminUsersPage() {
  const { users, isLoading, createUser, updateUser, deleteUser } = useUsers();
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [restrictTarget, setRestrictTarget] = useState<ManagedUser | null>(null);

  const filtered = users.filter((u) => includesMatch(u.username, search));

  // 削除・有効化/無効化の失敗（最後の管理者の 409 等）は編集ダイアログの中に出る（useMasterEditDelete）。
  // 作成・編集・視聴制限の保存の失敗は、各ダイアログが onSubmit の失敗を自分の中に出す
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<ManagedUser>({
      deleteFn: (u) => deleteUser(u.id),
      // 自分自身は削除できない（サーバー側でも 409）
      deleteReason: (u) => (u.id === currentUser?.id ? SELF_DELETE_REASON : undefined),
      menu: (u, { run, closeEdit: closeEditDialog }) => {
        const disabled = u.disabledAt !== null;
        return [
          {
            label: '視聴制限…',
            icon: u.maturityAllows.length > 0 ? ShieldAlert : ShieldCheck,
            // 視聴制限は別のダイアログ。編集を閉じてから開く（未保存の入力は捨てる）
            onSelect: () => {
              closeEditDialog();
              setRestrictTarget(u);
            }
          },
          {
            label: disabled ? '有効化' : '無効化',
            icon: disabled ? UserCheck : UserX,
            // 自分の無効化は締め出しになる（サーバーも 409）。押せない理由を先に見せる。有効化は止めない
            disabledReason: !disabled && u.id === currentUser?.id ? SELF_DISABLE_REASON : undefined,
            // 最後の管理者の無効化はサーバー側で 409。成功したら編集を閉じ、失敗は編集ダイアログの中に出す
            onSelect: async () => {
              const fallback = disabled ? '有効化に失敗しました' : '無効化に失敗しました';
              if (await run(() => updateUser(u.id, { disabled: !disabled }), { fallback })) {
                closeEditDialog();
              }
            }
          }
        ];
      }
    });

  return (
    <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
      <div className='mx-auto flex h-full max-w-5xl flex-col'>
        <div className='min-h-0 flex-1'>
          <MasterTableLayout
            title='ユーザー管理'
            searchValue={search}
            onSearchChange={setSearch}
            onAdd={() => setIsAddOpen(true)}
          >
            <MasterItemList isLoading={isLoading} isEmpty={filtered.length === 0} search={search}>
              {filtered.map((u) => (
                <AdminUserRow
                  key={u.id}
                  user={u}
                  isSelf={u.id === currentUser?.id}
                  onOpen={openEdit}
                />
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <UserFormDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        title='ユーザーを追加'
        onSubmit={async (data) => {
          await createUser(data as CreateUserInput);
          setIsAddOpen(false);
        }}
      />

      <UserFormDialog
        key={editTarget?.id ?? 'edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        title='ユーザーを編集'
        target={editTarget ?? undefined}
        isSelf={editTarget !== null && editTarget.id === currentUser?.id}
        actions={editActions}
        onSubmit={async (data) => {
          await updateUser(editTarget!.id, data as UpdateUserInput);
          closeEdit();
        }}
      />

      <UserRestrictionDialog
        key={restrictTarget?.id ?? 'restrict'}
        open={restrictTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRestrictTarget(null);
        }}
        target={restrictTarget}
        onSubmit={async (data) => {
          await updateUser(restrictTarget!.id, data);
          setRestrictTarget(null);
        }}
      />

      <DeleteConfirmDialog {...deleteConfirm} entityName={deleteTarget?.username ?? ''} />
    </div>
  );
}

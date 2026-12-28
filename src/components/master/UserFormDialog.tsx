import { useState } from 'react';
import { EntityFormDialog } from './EntityFormDialog/EntityFormDialog';
import type { FieldDef } from './EntityFormDialog/fields';
import type { MasterDialogActions } from './MasterDialogFooter/types';
import type { CreateUserInput, UpdateUserInput, ManagedUser } from '@/services/api';
import type { UserRole } from '@/services/auth';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** 未指定なら新規作成モード。指定すると編集モード（パスワードは任意入力になる） */
  target?: ManagedUser;
  /** 編集対象がログイン中の自分自身。権限は変えられない（管理権限を失って締め出されるため。サーバーも 409 で止める） */
  isSelf?: boolean;
  onSubmit: (data: CreateUserInput | UpdateUserInput) => Promise<void>;
  /** 視聴制限・有効化/無効化・削除など保存以外の操作。EntityFormDialog へそのまま渡す */
  actions?: MasterDialogActions;
}

const ROLE_OPTIONS = [
  { value: 'user', label: '一般（閲覧のみ）' },
  { value: 'admin', label: '管理者' }
] as const;

const SELF_ROLE_REASON = '自分自身の権限は変更できません';

const buildFields = (isEdit: boolean, isSelf: boolean): FieldDef[] => [
  { kind: 'text', key: 'username', label: 'ユーザー名', placeholder: 'ログイン名', required: true },
  {
    kind: 'password',
    key: 'password',
    label: isEdit ? 'パスワード（変更する場合のみ）' : 'パスワード',
    placeholder: '8文字以上',
    // 編集時は空欄＝変更しないなので必須にしない
    required: !isEdit
  },
  {
    kind: 'select',
    key: 'role',
    label: '権限',
    widthClass: 'w-56',
    options: ROLE_OPTIONS,
    // 追加（isEdit でない）では自分自身を指さない。値は今のまま送られる（サーバーは変化なしの role: 'admin' を通す）
    ...(isEdit && isSelf && { disabledReason: SELF_ROLE_REASON })
  }
];

export function UserFormDialog({
  open,
  onOpenChange,
  title,
  target,
  isSelf = false,
  onSubmit,
  actions
}: Props) {
  const isEdit = target !== undefined;
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(data: CreateUserInput | UpdateUserInput) {
    setError(null);
    try {
      await onSubmit(data);
    } catch (e) {
      // 最後の管理者の降格（409）などの理由を、開いたままのダイアログの中に見せる
      setError(e instanceof Error ? e.message : 'ユーザーの保存に失敗しました');
      // 握り潰すと EntityFormDialog が成功とみなして入力を空に戻すので投げ直す
      throw e;
    }
  }

  return (
    <EntityFormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
      title={title}
      fields={buildFields(isEdit, isSelf)}
      initialValues={
        target ? { username: target.username, password: '', role: target.role } : undefined
      }
      mapToSubmit={({ values: s }) => {
        const password = String(s['password'] ?? '');
        return {
          username: String(s['username'] ?? '').trim(),
          role: (s['role'] ?? 'user') as UserRole,
          // 編集時に空欄なら password キー自体を送らない（サーバー側は未指定=変更なし）
          ...(password ? { password } : {})
        };
      }}
      onSubmit={handleSubmit}
      error={error}
      actions={actions}
    />
  );
}

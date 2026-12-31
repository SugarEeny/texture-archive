import { useState } from 'react';
import type { TagCategoryInput } from '@/services/api';
import { EntityFormDialog } from './EntityFormDialog/EntityFormDialog';
import type { FieldDef } from './EntityFormDialog/fields';
import type { MasterDialogActions } from './MasterDialogFooter/types';
import { YesNoField } from './YesNoField';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialValues?: { id?: number; name: string; autoSplit?: boolean };
  onSubmit: (data: TagCategoryInput) => Promise<void>;
  /** 削除など保存以外の操作。EntityFormDialog へそのまま渡す */
  actions?: MasterDialogActions;
}

const FIELDS: FieldDef[] = [
  { kind: 'text', key: 'name', label: 'カテゴリー名', placeholder: 'カテゴリー名', required: true }
];

export function TagCategoryFormDialog({
  open,
  onOpenChange,
  title,
  initialValues,
  onSubmit,
  actions
}: Props) {
  const initialAutoSplit = initialValues?.autoSplit ?? false;
  const [autoSplit, setAutoSplit] = useState(initialAutoSplit);

  async function handleSubmit(data: TagCategoryInput) {
    await onSubmit(data);
    // 追加のダイアログは使い回される。前に選んだ印を次の追加へ持ち越さない
    setAutoSplit(initialAutoSplit);
  }

  return (
    <EntityFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      recordId={initialValues?.id}
      fields={FIELDS}
      initialValues={initialValues}
      mapToSubmit={({ values: s }) => ({ name: String(s['name'] ?? '').trim(), autoSplit })}
      onSubmit={handleSubmit}
      extraDirty={autoSplit !== initialAutoSplit}
      bodyExtra={() => (
        <YesNoField
          label='キャラと分けて付ける'
          note='あり にすると、未登録の「キャラA(制服)」に、登録済みの「キャラA」と、このカテゴリーの「制服」の両方が付きます'
          value={autoSplit}
          onChange={setAutoSplit}
        />
      )}
      actions={actions}
    />
  );
}

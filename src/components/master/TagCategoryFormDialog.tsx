import { EntityFormDialog } from './EntityFormDialog/EntityFormDialog';
import type { FieldDef } from './EntityFormDialog/fields';
import type { MasterDialogActions } from './MasterDialogFooter/types';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialValues?: { name: string };
  onSubmit: (data: { name: string }) => Promise<void>;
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
  return (
    <EntityFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      fields={FIELDS}
      initialValues={initialValues}
      mapToSubmit={({ values: s }) => ({ name: String(s['name'] ?? '').trim() })}
      onSubmit={onSubmit}
      actions={actions}
    />
  );
}

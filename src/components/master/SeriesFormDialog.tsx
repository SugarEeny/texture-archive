import { useState } from 'react';
import { EntityFormDialog } from './EntityFormDialog/EntityFormDialog';
import { AliasChipPanel } from './AliasChipPanel';
import type { FieldDef } from './EntityFormDialog/fields';
import type { MasterDialogActions } from './MasterDialogFooter/types';
import { useAliasChips } from '@/hooks/useAliasChips';

const ALIAS_HINT = '登録した別名で入力・検索しても、このシリーズとして解決されます';

interface SubmitData {
  title: string;
  /** 別名を触っていなければ付かない（サーバーは省略時に既存の別名へ触らない） */
  aliases?: string[];
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialValues?: { id?: number; title: string; aliases?: string[] };
  onSubmit: (data: SubmitData) => Promise<void>;
  /** 統合・削除など保存以外の操作。EntityFormDialog へそのまま渡す（保存の失敗 `error` とは別スロット） */
  actions?: MasterDialogActions;
}

const FIELDS: FieldDef[] = [
  { kind: 'text', key: 'title', label: 'タイトル', placeholder: 'シリーズタイトル', required: true }
];

export function SeriesFormDialog({
  open,
  onOpenChange,
  title,
  initialValues,
  onSubmit,
  actions
}: Props) {
  const aliases = useAliasChips(initialValues?.aliases);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(data: SubmitData) {
    setError(null);
    try {
      await onSubmit(data);
      aliases.resetAfterSubmit();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'シリーズの保存に失敗しました');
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
      recordId={initialValues?.id}
      fields={FIELDS}
      initialValues={initialValues}
      mapToSubmit={({ values: s }) => ({
        title: String(s['title'] ?? '').trim(),
        ...(aliases.submitAliases && { aliases: aliases.submitAliases })
      })}
      slotsAfter={{ title: () => <AliasChipPanel state={aliases} hint={ALIAS_HINT} /> }}
      extraDirty={aliases.isDirty}
      extraValid={aliases.isValid}
      onSubmit={handleSubmit}
      error={error}
      actions={actions}
    />
  );
}

import { useState } from 'react';
import { EntityFormDialog } from './EntityFormDialog/EntityFormDialog';
import { EntityLinksPanel } from './EntityLinksPanel';
import { AliasChipPanel } from './AliasChipPanel';
import type { FieldDef } from './EntityFormDialog/fields';
import type { MasterDialogActions } from './MasterDialogFooter/types';
import { useEntityLinkRows } from '@/hooks/useEntityLinkRows';
import { useAliasChips } from '@/hooks/useAliasChips';
import { entityIconUrl } from '@/utils/entityIconUrl';
import type { LinkRowPlatform } from '@/utils/entityLinkRows';
import type { EntityLink, EntityLinkInput } from '@/services/api';

const ALIAS_HINT = '登録した別名で入力・検索しても、このパブリッシャーとして解決されます';

interface SubmitData {
  name: string;
  /** 空なら null（サーバーで消す） */
  nameReading: string | null;
  iconFile: File | null;
  removeIcon: boolean;
  /** リンクを触っていなければ付かない（サーバーは省略時に既存リンクへ触らない） */
  links?: EntityLinkInput[];
  /** 別名を触っていなければ付かない（サーバーは省略時に既存の別名へ触らない） */
  aliases?: string[];
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialValues?: {
    id?: number;
    name: string;
    nameReading?: string | null;
    iconPath?: string | null;
    links?: EntityLink[];
    aliases?: string[];
  };
  /** 外部リンクの手動指定に使う候補 */
  platforms?: LinkRowPlatform[];
  onSubmit: (data: SubmitData) => Promise<void>;
  /** 統合・削除など保存以外の操作。EntityFormDialog へそのまま渡す（保存の失敗 `error` とは別スロット） */
  actions?: MasterDialogActions;
}

const FIELDS: FieldDef[] = [
  { kind: 'text', key: 'name', label: '名前', placeholder: 'パブリッシャー名', required: true },
  { kind: 'text', key: 'nameReading', label: '読み', placeholder: 'サイトの表記のまま（任意）' },
  {
    kind: 'iconPicker',
    key: 'icon',
    label: 'アイコン',
    resolveCurrentIconUrl: (iv) =>
      typeof iv.id === 'number' && typeof iv.iconPath === 'string'
        ? entityIconUrl('publishers', iv.id, iv.iconPath)
        : null
  }
];

export function PublisherFormDialog({
  open,
  onOpenChange,
  title,
  initialValues,
  platforms = [],
  onSubmit,
  actions
}: Props) {
  const links = useEntityLinkRows(initialValues?.links);
  const aliases = useAliasChips(initialValues?.aliases);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(data: SubmitData) {
    setError(null);
    try {
      await onSubmit(data);
      links.resetAfterSubmit();
      aliases.resetAfterSubmit();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'パブリッシャーの保存に失敗しました');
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
      initialValues={
        initialValues
          ? { ...initialValues, nameReading: initialValues.nameReading ?? '' }
          : undefined
      }
      mapToSubmit={({ values: s, icons: ic }) => ({
        name: String(s['name'] ?? '').trim(),
        nameReading: String(s['nameReading'] ?? '').trim() || null,
        iconFile: ic['icon']?.iconFile ?? null,
        removeIcon: ic['icon']?.removeIcon ?? false,
        ...(links.submitLinks && { links: links.submitLinks }),
        ...(aliases.submitAliases && { aliases: aliases.submitAliases })
      })}
      bodyExtra={() => (
        <EntityLinksPanel
          value={links.rows}
          onChange={links.setRows}
          platforms={platforms}
          scrollable={false}
        />
      )}
      slotsBeside={{ icon: () => <AliasChipPanel state={aliases} hint={ALIAS_HINT} /> }}
      size='wide'
      extraDirty={links.isDirty || aliases.isDirty}
      extraValid={links.isValid && aliases.isValid}
      onSubmit={handleSubmit}
      error={error}
      actions={actions}
    />
  );
}

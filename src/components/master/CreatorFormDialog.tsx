import { useState } from 'react';
import { EntityFormDialog } from './EntityFormDialog/EntityFormDialog';
import { EntityLinksPanel } from './EntityLinksPanel';
import { AliasChipPanel } from './AliasChipPanel';
import { CreatorAdultField } from './CreatorAdultField';
import { BannerImagePicker } from './BannerImagePicker/BannerImagePicker';
import { FIELDS } from './creatorFormFields';
import type { MasterDialogActions } from './MasterDialogFooter/types';
import { useEntityLinkRows } from '@/hooks/useEntityLinkRows';
import { useAliasChips } from '@/hooks/useAliasChips';
import { useAdultChoice } from '@/hooks/useAdultChoice';
import { useBannerImagePick } from '@/hooks/useBannerImagePick';
import { creatorCoverUrl, type BannerChange } from '@/utils/bannerImage';
import type { LinkRowPlatform } from '@/utils/entityLinkRows';
import type { EntityLink, EntityLinkInput } from '@/services/api';

const ALIAS_HINT = '登録した別名で入力・検索しても、このクリエイターとして解決されます';

interface SubmitData {
  name: string;
  distinguishingText: string | null;
  iconFile: File | null;
  removeIcon: boolean;
  /** リンクを触っていなければ付かない（サーバーは省略時に既存リンクへ触らない） */
  links?: EntityLinkInput[];
  /** 別名を触っていなければ付かない（サーバーは省略時に既存の別名へ触らない） */
  aliases?: string[];
  /** 成人向けを触っていなければ付かない（サーバーは省略時に現状を維持する） */
  adult?: boolean | null;
  /** カバーを触っていなければ付かない（選べば set、登録済みをクリアすれば clear） */
  cover?: BannerChange;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialValues?: {
    id?: number;
    name: string;
    distinguishingText: string | null;
    iconPath?: string | null;
    coverPath?: string | null;
    links?: EntityLink[];
    aliases?: string[];
    adult?: boolean | null;
  };
  /** 外部リンクの手動指定に使う候補 */
  platforms?: LinkRowPlatform[];
  onSubmit: (data: SubmitData) => Promise<void>;
  /** 統合・削除など保存以外の操作。EntityFormDialog へそのまま渡す（保存の失敗 `error` とは別スロット） */
  actions?: MasterDialogActions;
}

export function CreatorFormDialog({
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
  const adult = useAdultChoice(initialValues?.adult ?? null);
  // 初期 URL は mount 時に確定する（編集ダイアログは対象ごとに key で作り直される）
  const cover = useBannerImagePick(
    initialValues?.id != null
      ? creatorCoverUrl({ id: initialValues.id, coverPath: initialValues.coverPath ?? null })
      : null
  );
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(data: SubmitData) {
    setError(null);
    try {
      await onSubmit(data);
      links.resetAfterSubmit();
      aliases.resetAfterSubmit();
      adult.resetAfterSubmit();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'クリエイターの保存に失敗しました');
      // 握り潰すと EntityFormDialog が成功とみなして入力を空に戻すので投げ直す
      throw e;
    }
  }

  return (
    <EntityFormDialog
      size='wide'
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
          ? {
              ...initialValues,
              distinguishingText: initialValues.distinguishingText ?? ''
            }
          : undefined
      }
      mapToSubmit={({ values: s, icons: ic }) => ({
        name: String(s['name'] ?? '').trim(),
        distinguishingText: String(s['distinguishingText'] ?? '').trim() || null,
        iconFile: ic['icon']?.iconFile ?? null,
        removeIcon: ic['icon']?.removeIcon ?? false,
        ...(links.submitLinks && { links: links.submitLinks }),
        ...(aliases.submitAliases && { aliases: aliases.submitAliases }),
        ...(adult.submitAdult !== undefined && { adult: adult.submitAdult }),
        ...(cover.submitBanner && { cover: cover.submitBanner })
      })}
      bodyExtra={() => (
        <EntityLinksPanel
          value={links.rows}
          onChange={links.setRows}
          platforms={platforms}
          scrollable={false}
        />
      )}
      slotsAfter={{
        distinguishingText: () => (
          <div className='space-y-4'>
            <AliasChipPanel state={aliases} hint={ALIAS_HINT} />
            <CreatorAdultField state={adult} />
          </div>
        )
      }}
      slotsBeside={{
        icon: () => <BannerImagePicker preset='creatorCover' pick={cover} />
      }}
      extraDirty={links.isDirty || aliases.isDirty || adult.isDirty || cover.isDirty}
      extraValid={links.isValid && aliases.isValid}
      onSubmit={handleSubmit}
      error={error}
      actions={actions}
    />
  );
}

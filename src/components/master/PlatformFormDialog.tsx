import { useState } from 'react';
import { EntityFormDialog } from './EntityFormDialog/EntityFormDialog';
import { PlatformDomainsPanel } from './PlatformDomainsPanel';
import { AliasChipPanel } from './AliasChipPanel';
import type { FieldDef, FieldRow } from './EntityFormDialog/fields';
import type { MasterDialogActions } from './MasterDialogFooter/types';
import { usePlatformDomains } from '@/hooks/usePlatformDomains';
import { useAliasChips } from '@/hooks/useAliasChips';
import { entityIconUrl } from '@/utils/entityIconUrl';
import type { PlatformType } from '@/services/api';
import { BILLING_PERIODS } from '../../../server/helpers/subscriptionContracts/billingPeriod';
import type { BillingPeriod } from '../../../server/helpers/subscriptionContracts/billingPeriod';

export interface PlatformFormSubmit {
  name: string;
  type: PlatformType;
  iconFile: File | null;
  removeIcon: boolean;
  /** 請求の区切り。種別が subscription 以外でも値は保持して送る（サーバーは部分更新） */
  billingPeriod: BillingPeriod;
  /** ドメインを触っていなければ付かない（サーバーは省略時に既存ドメインへ触らない） */
  domains?: string[];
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
    type: PlatformType;
    iconPath?: string | null;
    domains?: string[];
    aliases?: string[];
    billingPeriod?: BillingPeriod;
    /** 拡張から受けた名前（仮登録の行だけ）。編集ダイアログの補足に見せる */
    sourceName?: string | null;
    provisional?: boolean;
  };
  onSubmit: (data: PlatformFormSubmit) => Promise<void>;
  /** 削除など保存以外の操作。EntityFormDialog へそのまま渡す（保存の失敗 `error` とは別スロット） */
  actions?: MasterDialogActions;
}

const ALIAS_HINT =
  '拡張がこの名前で送っても、このプラットフォームとして受けます。消すと、その名前で届いた投函は新しい仮登録になります';

const BILLING_PERIOD_LABELS: Record<BillingPeriod, string> = {
  rolling: '支払日から 1 か月',
  monthEnd: '月末締め'
};

const FIELDS: FieldDef[] = [
  { kind: 'text', key: 'name', label: '名前', placeholder: 'プラットフォーム名', required: true },
  {
    kind: 'select',
    key: 'type',
    label: 'タイプ',
    widthClass: 'w-48 @lg:w-full',
    options: [
      { value: 'purchase', label: '購入' },
      { value: 'subscription', label: 'サブスクリプション' },
      { value: 'social_media', label: 'ソーシャルメディア' }
    ]
  },
  {
    kind: 'select',
    key: 'billingPeriod',
    label: '請求の区切り',
    widthClass: 'w-48 @lg:w-full',
    options: BILLING_PERIODS.map((value) => ({ value, label: BILLING_PERIOD_LABELS[value] })),
    visibleWhen: { key: 'type', equals: 'subscription' }
  },
  {
    kind: 'iconPicker',
    key: 'icon',
    label: 'アイコン',
    resolveCurrentIconUrl: (iv) =>
      typeof iv.id === 'number' && typeof iv.iconPath === 'string'
        ? entityIconUrl('platforms', iv.id, iv.iconPath)
        : null
  }
];

// 種別と請求の区切りを 1 行に（@lg は欄の列の @container に対する幅）
const ROWS: ReadonlyArray<FieldRow> = [
  { keys: ['type', 'billingPeriod'], gridClass: '@lg:grid-cols-2' }
];

function SourceNameNote({ name }: { name: string }) {
  return <p className='text-xs text-muted-foreground'>拡張から受けた名前: {name}</p>;
}

export function PlatformFormDialog({
  open,
  onOpenChange,
  title,
  initialValues,
  onSubmit,
  actions
}: Props) {
  const domains = usePlatformDomains(initialValues?.domains);
  const aliases = useAliasChips(initialValues?.aliases);
  // 確認済みになった行には見せない（補足は「まだ確認していない」間の手がかり）
  const sourceName = initialValues?.provisional ? initialValues.sourceName : null;
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(data: PlatformFormSubmit) {
    setError(null);
    try {
      await onSubmit(data);
    } catch (e) {
      // 不正ドメインの 400 / 重複ドメインの 409 はそのまま見せてよい文言で返ってくる
      setError(e instanceof Error ? e.message : 'プラットフォームの保存に失敗しました');
      // 握り潰すと EntityFormDialog が成功とみなして入力を空に戻すので投げ直す
      throw e;
    }
    domains.resetAfterSubmit();
    aliases.resetAfterSubmit();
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
      mapToSubmit={({ values: s, icons: ic }) => ({
        name: String(s['name'] ?? '').trim(),
        type: (s['type'] ?? 'purchase') as PlatformType,
        billingPeriod: (s['billingPeriod'] ?? 'rolling') as BillingPeriod,
        iconFile: ic['icon']?.iconFile ?? null,
        removeIcon: ic['icon']?.removeIcon ?? false,
        ...(domains.submitDomains && { domains: domains.submitDomains }),
        ...(aliases.submitAliases && { aliases: aliases.submitAliases })
      })}
      slotsAfter={{ name: () => <AliasChipPanel state={aliases} hint={ALIAS_HINT} /> }}
      slotsBeside={{ icon: () => <PlatformDomainsPanel state={domains} /> }}
      bodyExtra={sourceName ? () => <SourceNameNote name={sourceName} /> : undefined}
      rows={ROWS}
      size='wide'
      extraDirty={domains.isDirty || aliases.isDirty}
      extraValid={domains.isValid && aliases.isValid}
      error={error}
      actions={actions}
      onSubmit={handleSubmit}
    />
  );
}

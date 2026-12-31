import { useContext, useMemo, useState } from 'react';
import { AuthContext } from '@/contexts/AuthContext';
import { PURCHASE_CURRENCIES } from '@/utils/pricePreset';
import { EntityFormDialog } from './EntityFormDialog/EntityFormDialog';
import { BannerImagePicker } from './BannerImagePicker/BannerImagePicker';
import type { FieldDef, FieldRow } from './EntityFormDialog/fields';
import type { MasterDialogActions } from './MasterDialogFooter/types';
import { useBannerImagePick } from '@/hooks/useBannerImagePick';
import { PLAN_DESCRIPTION_MAX_LENGTH } from '../../../server/helpers/subscriptionPlanLimits';
import { subscriptionPlanBannerUrl, type BannerChange } from '@/utils/bannerImage';

interface SubmitData {
  name: string;
  tier: number;
  authorId: number;
  /** 月額欄を出したときだけ付く（空なら fee / currency とも null = 消す） */
  fee?: number | null;
  currency?: string | null;
  /** 常に付く（空は null = 消す） */
  description: string | null;
  /** バナーを触っていなければ付かない（サーバは未指定なら既存のバナーに触らない） */
  banner?: BannerChange;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialValues?: {
    /** 現在のバナーの URL を組むのに使う（追加では無い） */
    id?: number;
    name: string;
    tier: number;
    authorId: number;
    archivedAt: string | null;
    bannerPath?: string | null;
    /** キーが有る = 金額を見られる応答（null は未設定）。キーが無ければ月額欄を出さない */
    fee?: number | null;
    currency?: string | null;
    description?: string | null;
  };
  creators: { id: number; name: string }[];
  onSubmit: (data: SubmitData) => Promise<void>;
  /** 廃止・削除など保存以外の操作。EntityFormDialog へそのまま渡す（保存の失敗 `error` とは別スロット） */
  actions?: MasterDialogActions;
}

/** 月額が空なら通貨ごと null（サーバは両方そろうか両方 null のみ受ける） */
function feeToSubmit(fee: unknown, currency: unknown) {
  const raw = String(fee ?? '').trim();
  if (raw === '') return { fee: null, currency: null };
  return { fee: Number(raw), currency: String(currency || 'JPY') };
}

// @lg は欄の列の @container に対する幅。SP は今までどおり縦積み（ティアは w-24）
const NAME_TIER_ROW: FieldRow = {
  keys: ['name', 'tier'],
  gridClass: '@lg:grid-cols-[minmax(0,1fr)_112px]'
};
const AUTHOR_FEE_ROW: FieldRow = {
  keys: ['authorId', 'fee', 'currency'],
  gridClass: 'grid-cols-[112px_minmax(0,1fr)] @lg:grid-cols-[minmax(0,1fr)_112px_96px]',
  cellClass: { authorId: 'col-span-2 @lg:col-span-1' }
};
// 月額欄が無いとき（金額を見られない編集など）は作者を全幅のままにする
const ROWS_WITH_FEE = [NAME_TIER_ROW, AUTHOR_FEE_ROW];
const ROWS_WITHOUT_FEE = [NAME_TIER_ROW];

export function SubscriptionPlanFormDialog({
  open,
  onOpenChange,
  title,
  initialValues,
  creators,
  onSubmit,
  actions
}: Props) {
  // 初期 URL は mount 時に確定する（編集ダイアログは対象ごとに key で作り直される）
  const pick = useBannerImagePick(
    initialValues?.id != null
      ? subscriptionPlanBannerUrl({
          id: initialValues.id,
          bannerPath: initialValues.bannerPath ?? null
        })
      : null
  );
  // 編集は応答に fee キーが有るか（見られる人にだけ載る）、追加は admin かで決める。
  // useAuth は Provider が無いと投げるので、Context を直接読んで無ければ「見られない」とする
  const isAdmin = useContext(AuthContext)?.isAdmin ?? false;
  const showFee = initialValues ? 'fee' in initialValues : isAdmin;
  const currentCurrency = initialValues?.currency ?? null;
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(data: SubmitData) {
    setError(null);
    try {
      await onSubmit(data);
      // 追加ダイアログは開閉後も mount されたままなので、成功したら画像の選択も戻す
      pick.reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'プランの保存に失敗しました');
      // 握り潰すと EntityFormDialog が成功とみなして入力を空に戻すので投げ直す
      throw e;
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next) setError(null);
    onOpenChange(next);
  }

  const currencyOptions = useMemo(() => {
    const base: string[] = [...PURCHASE_CURRENCIES];
    // 既存の通貨が選択肢に無い（EUR など）と select が空に見えるので足す
    if (currentCurrency && !base.includes(currentCurrency)) base.push(currentCurrency);
    return base.map((c) => ({ value: c, label: c }));
  }, [currentCurrency]);

  const fields: FieldDef[] = useMemo(
    () => [
      { kind: 'text', key: 'name', label: 'プラン名', placeholder: 'プラン名', required: true },
      {
        kind: 'number',
        key: 'tier',
        label: 'ティア',
        placeholder: '1',
        min: 0,
        minExclusive: true,
        widthClass: 'w-24 @lg:w-full',
        required: true
      },
      {
        kind: 'asyncSelect',
        key: 'authorId',
        label: '作者',
        options: creators,
        placeholder: '作者を選択',
        required: true
      },
      ...(showFee
        ? ([
            {
              kind: 'number',
              key: 'fee',
              label: '月額',
              placeholder: '500',
              min: 0,
              widthClass: 'w-full'
            },
            {
              kind: 'select',
              key: 'currency',
              label: '通貨',
              options: currencyOptions,
              widthClass: 'w-24'
            }
          ] satisfies FieldDef[])
        : []),
      // rows に入れず全幅の 1 欄。月額の行（あれば）の後ろ = 最後に置く
      {
        kind: 'textarea',
        key: 'description',
        label: '説明文',
        placeholder: 'プランの説明',
        rows: 3,
        maxLength: PLAN_DESCRIPTION_MAX_LENGTH
      }
    ],
    [creators, showFee, currencyOptions]
  );

  return (
    <EntityFormDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      recordId={initialValues?.id}
      fields={fields}
      rows={showFee ? ROWS_WITH_FEE : ROWS_WITHOUT_FEE}
      size='wide'
      initialValues={initialValues}
      mapToSubmit={({ values: s }) => ({
        name: String(s['name'] ?? '').trim(),
        tier: Number(s['tier'] ?? 0),
        authorId: Number(s['authorId'] ?? 0),
        description: String(s['description'] ?? '').trim() || null,
        ...(showFee && feeToSubmit(s['fee'], s['currency'])),
        ...(pick.submitBanner && { banner: pick.submitBanner })
      })}
      bodyExtra={() => <BannerImagePicker pick={pick} />}
      // pick.error（断った選択の理由）では保存を止めない: 断った選択は状態に入らないので、
      // 直前の状態のまま他の変更を保存できる
      extraDirty={pick.isDirty}
      onSubmit={handleSubmit}
      error={error}
      actions={actions}
    />
  );
}

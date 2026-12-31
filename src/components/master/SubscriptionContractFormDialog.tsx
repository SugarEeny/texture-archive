import { useMemo, useState } from 'react';
import { EntityFormDialog } from './EntityFormDialog/EntityFormDialog';
import type { FieldDef, FieldRow } from './EntityFormDialog/fields';
import type { MasterDialogActions } from './MasterDialogFooter/types';
import {
  CYCLE_LABELS,
  contractTargetOf,
  decodeContractTarget,
  encodeContractTarget
} from '@/utils/subscriptionContractDisplay';
import type {
  PlatformWithUsage,
  SubscriptionContract,
  SubscriptionContractInput,
  SubscriptionCycle,
  SubscriptionPlanWithUsage
} from '@/services/api';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** includeArchived=true で取ったもの。廃止プランの過去契約も編集できるように */
  plans: SubscriptionPlanWithUsage[];
  /** 全プラットフォーム。定額（subscription）だけをここで絞る */
  platforms: PlatformWithUsage[];
  creators: { id: number; name: string }[];
  initialValues?: SubscriptionContract;
  onSubmit: (data: SubscriptionContractInput) => Promise<void>;
  /** 削除など保存以外の操作。EntityFormDialog へそのまま渡す（保存の失敗 `error` とは別スロット） */
  actions?: MasterDialogActions;
}

const CYCLE_OPTIONS = (Object.keys(CYCLE_LABELS) as SubscriptionCycle[]).map((cycle) => ({
  value: cycle,
  label: CYCLE_LABELS[cycle]
}));

// 金額と周期・開始日と終了日を並べる。@lg は欄の列の @container に対する幅（SP は縦積み）
const ROWS: ReadonlyArray<FieldRow> = [
  { keys: ['amount', 'cycle'], gridClass: '@lg:grid-cols-2' },
  { keys: ['startedAt', 'endedAt'], gridClass: '@lg:grid-cols-2' }
];

/**
 * サブスク契約の追加・編集。
 *
 * **プランとプラットフォームの排他は select 1つに畳んで構造的に不可能にしている**
 * （別々の入力にすると「両方入っている」「どちらも空」が作れてしまい、サーバが 400 を返す）。
 * 同じ理由で、単発契約の終了日は入力値があっても送らない。
 */
export function SubscriptionContractFormDialog({
  open,
  onOpenChange,
  title,
  plans,
  platforms,
  creators,
  initialValues,
  onSubmit,
  actions
}: Props) {
  const [error, setError] = useState<string | null>(null);

  const creatorNames = useMemo(() => new Map(creators.map((c) => [c.id, c.name])), [creators]);

  const targetOptions = useMemo(
    () => [
      ...plans.map((p) => ({
        value: encodeContractTarget({ kind: 'plan', id: p.id }),
        label: `プラン: ${creatorNames.get(p.authorId) ?? '不明'} / ${p.name}${
          p.archivedAt ? '（廃止済み）' : ''
        }`
      })),
      ...platforms
        .filter((pf) => pf.type === 'subscription')
        .map((pf) => ({
          value: encodeContractTarget({ kind: 'platform', id: pf.id }),
          label: `プラットフォーム: ${pf.name}`
        }))
    ],
    [plans, platforms, creatorNames]
  );

  const fields: FieldDef[] = useMemo(
    () => [
      // プランは100件規模になるので検索付き。ラベルに作者名を含めてあるため、
      // 作者名を打てば「クリエイターで絞る」がこの1欄で足りる。
      // options はプラン/プラットフォームの取得後に埋まるので required=未選択始まり
      // （先頭を既定にすると、選んだ覚えのない相手に契約が付く）
      {
        kind: 'searchableSelect',
        key: 'target',
        label: '契約対象',
        options: targetOptions,
        placeholder: '契約対象を選択',
        required: true
      },
      {
        kind: 'number',
        key: 'amount',
        label: '1回の課金額',
        placeholder: '500',
        min: 0,
        widthClass: 'w-32 @lg:w-full',
        required: true
      },
      // 周期は静的な選択肢で、ほとんどが月額。required にせず先頭（月額）を既定にする
      {
        kind: 'select',
        key: 'cycle',
        label: '課金周期',
        options: CYCLE_OPTIONS,
        widthClass: 'w-32 @lg:w-full'
      },
      { kind: 'date', key: 'startedAt', label: '開始日', required: true },
      { kind: 'date', key: 'endedAt', label: '終了日（この日まで契約）' },
      { kind: 'text', key: 'note', label: 'メモ', placeholder: '任意' }
    ],
    [targetOptions]
  );

  const dialogInitialValues = useMemo(() => {
    if (!initialValues) return undefined;
    const target = contractTargetOf(initialValues);
    return {
      target: target ? encodeContractTarget(target) : '',
      amount: initialValues.amount,
      cycle: initialValues.cycle,
      startedAt: initialValues.startedAt,
      endedAt: initialValues.endedAt ?? '',
      note: initialValues.note ?? ''
    };
  }, [initialValues]);

  async function handleSubmit(data: SubscriptionContractInput) {
    setError(null);
    try {
      await onSubmit(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'サブスク契約の保存に失敗しました');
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
      fields={fields}
      rows={ROWS}
      size='wide'
      initialValues={dialogInitialValues}
      mapToSubmit={({ values: s }) => {
        const target = decodeContractTarget(String(s['target'] ?? ''));
        const cycle = String(s['cycle'] ?? 'monthly') as SubscriptionCycle;
        const endedAt = String(s['endedAt'] ?? '').trim();
        const amount = Number(s['amount'] ?? 0);
        return {
          planId: target?.kind === 'plan' ? target.id : null,
          platformId: target?.kind === 'platform' ? target.id : null,
          amount,
          cycle,
          startedAt: String(s['startedAt'] ?? ''),
          // 単発は期間を持たない。サーバは once + 終了日を 400 で弾く
          endedAt: cycle === 'once' || endedAt === '' ? null : endedAt,
          note: String(s['note'] ?? '').trim() || null,
          // PUT は全項目の置き換え。このフォームが扱わない項目も送らないと既定値へ戻る
          currency: initialValues?.currency,
          source: initialValues?.source,
          externalRef: initialValues?.externalRef,
          // 金額を変えたら元の換算額は嘘になるので落とし、サーバー側の換算規則に任せる
          baseAmount:
            initialValues && amount === initialValues.amount ? initialValues.baseAmount : undefined
        };
      }}
      onSubmit={handleSubmit}
      error={error}
      actions={actions}
    />
  );
}

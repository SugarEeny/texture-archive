import type {
  PlatformWithUsage,
  SubscriptionContract,
  SubscriptionPlanWithUsage
} from '@/services/api';
import { CYCLE_LABELS, contractStatus } from '@/utils/subscriptionContractDisplay';
import type { MasterFilterDef } from '../types';

const STATUS_LABELS = { active: '継続中', ended: '終了' } as const;

/**
 * 契約が実際に紐づくプラットフォーム ID を解決する。
 * プラットフォーム定額の契約は自身の `platformId`、プラン契約はそのプランの `platformIds`
 * （複数の作品で使われているプランなら複数）で当てる。行ごとの `find` を避けるため
 * `platformIdsByPlan`（planId → platformIds の Map）を1回だけ構築して渡す。
 */
function resolveContractPlatformIds(
  contract: SubscriptionContract,
  platformIdsByPlan: ReadonlyMap<number, readonly number[]>
): readonly number[] {
  if (contract.platformId !== null) return [contract.platformId];
  if (contract.planId !== null) return platformIdsByPlan.get(contract.planId) ?? [];
  return [];
}

/** 1回の課金額（月額換算はしない）。currency が baseCurrency と同じなら amount、違えば baseAmount */
function contractCompareAmount(contract: SubscriptionContract): number | null {
  return contract.currency === contract.baseCurrency ? contract.amount : contract.baseAmount;
}

/**
 * サブスク契約一覧の絞り込み条件定義。
 * options（プラットフォーム）は**絞り込み前の全契約**から解決した値の和集合を、
 * `platforms` 一覧の順（= プラン画面の並びと揃える）で持つ。一覧に無い
 * （削除済みの）id は末尾に回す。
 */
export function buildContractFilterDefs(
  contracts: readonly SubscriptionContract[],
  plans: readonly SubscriptionPlanWithUsage[],
  platforms: readonly PlatformWithUsage[],
  labelsReady: boolean
): MasterFilterDef<SubscriptionContract>[] {
  const platformIdsByPlan = new Map<number, readonly number[]>(
    plans.map((p) => [p.id, p.platformIds])
  );
  const platformNameById = new Map(platforms.map((p) => [p.id, p.name]));

  const platformIdSet = new Set<number>();
  for (const c of contracts) {
    for (const id of resolveContractPlatformIds(c, platformIdsByPlan)) platformIdSet.add(id);
  }
  const orderedPlatformIds: number[] = [];
  for (const p of platforms) {
    if (platformIdSet.has(p.id)) orderedPlatformIds.push(p.id);
  }
  for (const id of platformIdSet) {
    if (!platformNameById.has(id)) orderedPlatformIds.push(id);
  }
  const platformOptions = orderedPlatformIds.map((id) => ({
    id: String(id),
    label: platformNameById.get(id) ?? `#${id}`
  }));

  return [
    {
      kind: 'multi',
      key: 'platform',
      label: 'プラットフォーム',
      options: platformOptions,
      resolveLabel: (id) => platformNameById.get(Number(id)) ?? null,
      valuesOf: (c) => resolveContractPlatformIds(c, platformIdsByPlan).map(String),
      allowMatchAll: true,
      labelsReady
    },
    {
      kind: 'range',
      key: 'amount',
      label: '金額',
      unit: '¥',
      valueOf: contractCompareAmount,
      formatValue: (n) => `¥${n.toLocaleString('ja-JP')}`
    },
    {
      kind: 'choice',
      key: 'cycle',
      label: '周期',
      options: (['monthly', 'yearly', 'once'] as const).map((c) => ({
        id: c,
        label: CYCLE_LABELS[c]
      })),
      valueOf: (c) => c.cycle
    },
    {
      kind: 'choice',
      key: 'status',
      label: '状態',
      options: [
        { id: 'active', label: STATUS_LABELS.active },
        { id: 'ended', label: STATUS_LABELS.ended }
      ],
      valueOf: (c) => contractStatus(c)
    }
  ];
}

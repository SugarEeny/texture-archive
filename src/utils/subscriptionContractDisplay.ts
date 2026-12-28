import type { SubscriptionCycle } from '@/services/api';

export const CYCLE_LABELS: Record<SubscriptionCycle, string> = {
  monthly: '月額',
  yearly: '年額',
  once: '単発'
};

/** 契約の対象。プラン契約とプラットフォーム定額は**排他** */
export interface ContractTarget {
  kind: 'plan' | 'platform';
  id: number;
}

/**
 * 対象を select 1つ分の値へ畳む。
 *
 * 排他をフォームの構造で不可能にするための表現で、`planId` と `platformId` を
 * 別々の入力にすると「両方入っている」「どちらも空」が作れてしまう（サーバは 400）。
 */
export function encodeContractTarget(target: ContractTarget): string {
  return `${target.kind}:${target.id}`;
}

/** `encodeContractTarget` の逆。壊れた値は null（呼び出し側が送信を止める） */
export function decodeContractTarget(value: string): ContractTarget | null {
  const [kind, rawId] = value.split(':');
  if (kind !== 'plan' && kind !== 'platform') return null;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return { kind, id };
}

/** 既存契約の planId / platformId から対象を復元する（編集時の初期値用） */
export function contractTargetOf(contract: {
  planId: number | null;
  platformId: number | null;
}): ContractTarget | null {
  if (contract.planId != null) return { kind: 'plan', id: contract.planId };
  if (contract.platformId != null) return { kind: 'platform', id: contract.platformId };
  return null;
}

/**
 * 期間は閉区間 `[開始日, 終了日]`（終了日は最後に有効な日）。終了日が無ければ継続中。
 *
 * **単発（once）は期間を持たない**ので支払日だけを返す。`endedAt` が常に null なため、
 * 他と同じ書式に流すと「2026-05-10 〜 継続中」という、契約が続いているかのような
 * 嘘の表示になる（実機で発見）。
 */
export function formatContractPeriod(contract: {
  startedAt: string;
  endedAt: string | null;
  cycle: SubscriptionCycle;
}): string {
  if (contract.cycle === 'once') return contract.startedAt;
  return `${contract.startedAt} 〜 ${contract.endedAt ?? '継続中'}`;
}

/** 契約の継続状態。単発は期間を持たないので判定しない（null） */
export type ContractStatus = 'active' | 'ended';

/**
 * `SubscriptionContractRow` の行バッジ判定を切り出したもの。
 * 単発（once）は期間を持たないので、continuing/ended のどちらを返しても嘘になる（null）。
 */
export function contractStatus(contract: {
  endedAt: string | null;
  cycle: SubscriptionCycle;
}): ContractStatus | null {
  if (contract.cycle === 'once') return null;
  return contract.endedAt === null ? 'active' : 'ended';
}

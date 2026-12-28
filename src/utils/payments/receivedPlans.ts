import type { CollectedPlanDto } from '../../../server/helpers/inbox/payments/paymentDtoTypes';

export type ReceivedPlanStatus = 'unregistered' | 'registered' | 'gone';

export const RECEIVED_PLAN_STATUS_LABEL: Record<ReceivedPlanStatus, string> = {
  unregistered: '未登録',
  registered: 'マスタに登録済み',
  gone: 'サイトから消えた'
};

/** 届いたプランの状態。消えている → 消えた / マスタに結んである → 登録済み / 他 → 未登録 */
export function receivedPlanStatus(plan: CollectedPlanDto): ReceivedPlanStatus {
  if (plan.gone) return 'gone';
  return plan.planId !== null ? 'registered' : 'unregistered';
}

export interface ReceivedPlansSummary {
  count: number;
  unregistered: number;
  /** 畳んだ見出しに出す内訳（未登録・いま支援中のみ。0 件の項目は省く）。例 「未登録 3 ・ いま支援中 1」 */
  text: string;
}

export function summarizeReceivedPlans(plans: readonly CollectedPlanDto[]): ReceivedPlansSummary {
  let unregistered = 0;
  let supporting = 0;
  for (const p of plans) {
    if (receivedPlanStatus(p) === 'unregistered') unregistered++;
    if (p.supporting) supporting++;
  }
  const parts: string[] = [];
  if (unregistered > 0) parts.push(`${RECEIVED_PLAN_STATUS_LABEL.unregistered} ${unregistered}`);
  if (supporting > 0) parts.push(`いま支援中 ${supporting}`);
  return { count: plans.length, unregistered, text: parts.join(' ・ ') };
}

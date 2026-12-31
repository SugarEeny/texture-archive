import type { PrismaClient } from '../prismaClient';
import { toAmount } from '../stats/moneyAmount';
import type { CollectedPayload } from './collectedSchema';
import type { CollectedPlanSuggestion } from './collectedDtoTypes';
import { pickPlanForRequiredFee } from './pickPlanForRequiredFee';

/** 必要額を満たすプランの候補。必要額が無い・作者が未解決・該当なしなら null */
export async function suggestPlan(
  db: PrismaClient,
  platformId: number,
  payload: CollectedPayload,
  resolved: { primaryCreator: { creatorId: number | null } | null }
): Promise<CollectedPlanSuggestion | null> {
  const { requiredFee } = payload;
  const creatorId = resolved.primaryCreator?.creatorId ?? null;
  if (!requiredFee || creatorId === null) return null;
  const plans = await db.subscriptionPlan.findMany({
    where: { authorId: creatorId, archivedAt: null },
    // 月額は既定の取得結果から外れている（prismaClient の全体 omit）ので明示的に取る
    select: {
      id: true,
      name: true,
      tier: true,
      fee: true,
      currency: true,
      archivedAt: true,
      collectedPlan: { select: { platformId: true, supporting: true } }
    }
  });
  const picked = pickPlanForRequiredFee(
    requiredFee,
    plans.map((p) => ({ ...p, fee: toAmount(p.fee) })),
    platformId
  );
  if (!picked) return null;
  return {
    creatorId,
    planId: picked.id,
    name: picked.name,
    fee: picked.fee,
    currency: picked.currency,
    requiredFee
  };
}

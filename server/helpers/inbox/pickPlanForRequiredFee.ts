/**
 * 採録の「閲覧に必要な支援額」から、既定に入れるプランを選ぶ純関数。
 *
 * 母集団は呼び出し側が渡した「その作者のプラン」のうち、廃止されておらず月額があり、
 * 通貨が必要額と同じもの。さらに採録と同じ platform の CollectedPlan（サイト上のプラン）に
 * 結ばれたものがあれば、それだけに絞る（サイトと無関係に手で作ったプランより、
 * サイトの実プランに結んだものを信用する）。選び方は「月額が必要額以上のうち一番安い」。
 * 同額は supporting → tier の小さい順 → id。必要額 0 は「どれでも読める」で決められないので null。
 */

export interface PlanForPick {
  id: number;
  name: string;
  tier: number;
  fee: number | null;
  currency: string | null;
  archivedAt: Date | null;
  /** サイト上のプランに結ばれていれば、その platform と supporting */
  collectedPlan: { platformId: number; supporting: boolean } | null;
}

export interface PickedPlan {
  id: number;
  name: string;
  fee: number;
  currency: string;
}

type Candidate = PlanForPick & { fee: number };

export function pickPlanForRequiredFee(
  requiredFee: { amount: number; currency: string },
  plans: PlanForPick[],
  platformId: number
): PickedPlan | null {
  if (requiredFee.amount <= 0) return null;
  const population = plans.filter(
    (p): p is Candidate =>
      p.archivedAt === null && p.fee !== null && p.currency === requiredFee.currency
  );
  const linked = population.filter((p) => p.collectedPlan?.platformId === platformId);
  const pool = linked.length > 0 ? linked : population;
  const best = pool
    .filter((p) => p.fee >= requiredFee.amount)
    .sort(
      (a, b) =>
        a.fee - b.fee ||
        supportingRank(a, platformId) - supportingRank(b, platformId) ||
        a.tier - b.tier ||
        a.id - b.id
    )[0];
  if (!best) return null;
  return { id: best.id, name: best.name, fee: best.fee, currency: requiredFee.currency };
}

/** supporting（支援中のプラン）を先に */
function supportingRank(p: PlanForPick, platformId: number): number {
  return p.collectedPlan?.platformId === platformId && p.collectedPlan.supporting ? 0 : 1;
}

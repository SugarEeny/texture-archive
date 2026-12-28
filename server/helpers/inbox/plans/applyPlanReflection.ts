import type { Prisma } from '../../prismaClient';
import { planReflection, type PlanReflection } from './planReflection';
import { toAmount } from '../../stats/moneyAmount';

/**
 * そのクリエイターに対応する全支払先の受け皿の行を、クリエイターのプランへ反映する
 * （計画は純関数 `planReflection`。ここは読み出しと書き込みだけ）。
 *
 * 書く順序は **外す → 上書き → 作って結ぶ → 既存へ結ぶ**。`CollectedPlan.planId` は `@unique` なので
 * 元の行から外してから結ぶ。改名は計画が逐次衝突を見て作った順序のまま適用する
 * （`@@unique([authorId, name])` を途中でも破らない）。
 *
 * 呼び出し側のトランザクションの中で呼ぶ。`fee` / `currency` は全体 omit（prismaClient.ts）で
 * 既定では取れないので、`select` で明示して読む（select に書けば omit より優先される）。
 */
export interface ReflectionSummary {
  created: number;
  updated: number;
  bound: number;
  renameSkipped: PlanReflection['renameSkipped'];
  conflicts: PlanReflection['conflicts'];
}

export async function applyPlanReflection(
  tx: Prisma.TransactionClient,
  creatorId: number
): Promise<ReflectionSummary> {
  const payees = await tx.collectedPayeeCreator.findMany({
    where: { creatorId },
    select: { platformId: true, payeeExternalId: true }
  });
  const empty = { created: 0, updated: 0, bound: 0, renameSkipped: [], conflicts: [] };
  if (payees.length === 0) return empty;

  const [rows, plans] = await Promise.all([
    tx.collectedPlan.findMany({
      where: {
        OR: payees.map((p) => ({
          platformId: p.platformId,
          creatorExternalId: p.payeeExternalId
        }))
      },
      select: {
        id: true,
        platformId: true,
        planExternalId: true,
        name: true,
        fee: true,
        currency: true,
        position: true,
        goneAt: true,
        planId: true,
        description: true
      }
    }),
    tx.subscriptionPlan.findMany({
      where: { authorId: creatorId },
      select: {
        id: true,
        name: true,
        fee: true,
        currency: true,
        tier: true,
        archivedAt: true,
        description: true,
        collectedPlan: { select: { id: true } }
      }
    })
  ]);

  const plan = planReflection(
    rows.map((r) => ({ ...r, fee: r.fee.toNumber() })),
    plans.map(({ collectedPlan, ...p }) => ({
      ...p,
      fee: toAmount(p.fee),
      collectedPlanRowId: collectedPlan?.id ?? null
    }))
  );

  if (plan.unbindRowIds.length > 0) {
    await tx.collectedPlan.updateMany({
      where: { id: { in: plan.unbindRowIds } },
      data: { planId: null, bannerSourceHash: null }
    });
  }
  for (const u of plan.updates) {
    await tx.subscriptionPlan.update({ where: { id: u.planId }, data: u.data });
  }
  for (const c of plan.creates) {
    const created = await tx.subscriptionPlan.create({
      data: {
        authorId: creatorId,
        name: c.name,
        fee: c.fee,
        currency: c.currency,
        tier: c.tier,
        archivedAt: c.archivedAt,
        description: c.description
      },
      select: { id: true }
    });
    await tx.collectedPlan.update({
      where: { id: c.rowId },
      data: { planId: created.id, bannerSourceHash: null }
    });
  }
  for (const b of plan.binds) {
    // 別のプランへ付け替えた行は、前のプランへ書いた画像のハッシュを引き継がない
    await tx.collectedPlan.update({
      where: { id: b.rowId },
      data: { planId: b.planId, bannerSourceHash: null }
    });
  }

  return {
    created: plan.counts.created,
    updated: plan.counts.updated,
    bound: plan.counts.bound,
    renameSkipped: plan.renameSkipped,
    conflicts: plan.conflicts
  };
}

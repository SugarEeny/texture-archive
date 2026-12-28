import type { Prisma, PrismaClient } from '../../prismaClient';
import { HttpError } from '../../HttpError';
import { applyPlanReflection } from '../plans/applyPlanReflection';

/**
 * 決済の確定で「サイトのプラン」（`CollectedPlan`）を契約の対象に選んだときの、プランの解決
 * （`docs/inbox-extension.md` §16・§18）。
 *
 * **反映を取り込みと同じトランザクションに入れる**: 人が選んだプランが契約の対象そのものなので、
 * プランが作れなかったのに契約だけ残ると対象が欠ける。反映が落ちる・名前が衝突する・期間が重なるのどれでも
 * 全体を巻き戻す。対して、プランを選ばない確定（planId / platformId）は契約と決済の結びを守るため、
 * 反映は**コミット後**に別トランザクションで行い、失敗しても成功を返す（`reflectPlansAfterImport`）。
 * バナーはここでは書かない。コミット後に `importProposal` が `syncBannersAfterImport` で受け皿の画像を写す。
 */

export const SITE_PLAN_NEEDS_CREATOR = 'サイトのプランを登録するには、クリエイターを選んでください';

const STALE = '案が古くなっています。画面を開き直して、案を確かめ直してください';

/** 事前の確認（何も書かない）。支払先・プラットフォームが案と違う行は 404、消えた行は 409 */
export async function assertSitePlanUsable(
  db: PrismaClient,
  collectedPlanId: number,
  platformId: number,
  payeeExternalId: string
): Promise<void> {
  const row = await db.collectedPlan.findUnique({
    where: { id: collectedPlanId },
    select: { platformId: true, creatorExternalId: true, goneAt: true }
  });
  if (!row || row.platformId !== platformId || row.creatorExternalId !== payeeExternalId) {
    throw new HttpError(404, 'サイトのプランが見つかりません');
  }
  if (row.goneAt !== null) throw new HttpError(409, STALE);
}

/**
 * 対応表を覚え → そのクリエイターの受け皿を反映し → 行の結び先のプラン id を返す。
 * 行が既に結ばれていればそのプランを使う（反映は冪等で、プランは増えない）。
 * 呼び出し側のトランザクションの中で呼ぶ。
 */
export async function resolveSitePlanId(
  tx: Prisma.TransactionClient,
  args: { collectedPlanId: number; creatorId: number; platformId: number; payeeExternalId: string }
): Promise<number> {
  const { collectedPlanId, creatorId, platformId, payeeExternalId } = args;
  await tx.collectedPayeeCreator.upsert({
    where: { platformId_payeeExternalId: { platformId, payeeExternalId } },
    create: { platformId, payeeExternalId, creatorId },
    update: { creatorId }
  });
  await applyPlanReflection(tx, creatorId);
  const row = await tx.collectedPlan.findUniqueOrThrow({
    where: { id: collectedPlanId },
    select: { name: true, planId: true }
  });
  if (row.planId === null) {
    throw new HttpError(
      400,
      `サイトのプラン『${row.name}』をマスタに登録できませんでした。同じ名前のプランが別のサイトのプランに結ばれています`
    );
  }
  return row.planId;
}

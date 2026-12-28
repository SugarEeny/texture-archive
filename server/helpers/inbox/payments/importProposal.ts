import type { Prisma, PrismaClient } from '../../prismaClient';
import { HttpError } from '../../HttpError';
import { resolvePlatformId } from '../resolvePlatformId';
import { assertContractIsPlaceable } from '../../subscriptionContracts/placeContract';
import {
  buildContractData,
  dayToUtcDate,
  parseContractBody,
  utcDateToDay,
  type ContractInput
} from '../../../routes/subscriptionContractsDto';
import { logger } from '../../logger';
import { applyPlanReflection } from '../plans/applyPlanReflection';
import { syncPlanBanners } from '../plans/syncPlanBanners';
import { reflectProfilesForCreator } from '../creatorProfiles/reflectCreatorProfiles';
import { SITE_PLAN_NEEDS_CREATOR, assertSitePlanUsable, resolveSitePlanId } from './sitePlanTarget';
import { buildPayeeProposals } from './payeeProposals';
import type { PaymentProposal } from './planPaymentProposals';

/**
 * 決済の案を契約として確定する（`docs/inbox-extension.md` §16-4。人が確定する側）。
 *
 * **古い案で書かない**: 画面に出した案は表示後に決済が増えたり印が付いたりして変わりうるので、
 * サーバーがその支払先の全決済から畳み直して案を作り直し、要求（種類・決済の集合・契約）と一致する案が
 * 今もあることを確かめる。無ければ 409。契約の置ける判定は手入力と同じ `assertContractIsPlaceable`。
 * 書き込みは 1 トランザクション（契約・決済の結び・支払先の対応）。
 */

export interface ImportProposalRequest {
  platform: string;
  payeeExternalId: string;
  kind: 'new' | 'extend' | 'end';
  paymentIds: number[];
  contractId?: number;
  /** new のみ。契約の対象 */
  target?: { planId: number } | { platformId: number } | { collectedPlanId: number };
  /** new のみ。人が直した値（省略は案の値） */
  startedAt?: string;
  endedAt?: string | null;
  amount?: number;
  currency?: string;
  /** 支払先 → クリエイターの対応を覚える */
  creatorId?: number;
}

export interface ImportProposalResult {
  contractId: number;
  /** 契約に結んだ決済の件数（end は 0） */
  linked: number;
}

const STALE_MESSAGE = '案が古くなっています。画面を開き直して、案を確かめ直してください';

function sameIds(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');
}

function findProposal(
  proposals: PaymentProposal[],
  req: ImportProposalRequest
): PaymentProposal | null {
  return (
    proposals.find(
      (p) =>
        p.kind === req.kind &&
        sameIds(p.paymentIds, req.paymentIds) &&
        (p.kind === 'extend' || p.kind === 'end' ? p.contractId === req.contractId : true)
    ) ?? null
  );
}

/** 契約の現在の値を、置ける判定の入力へ（期間・対象だけが判定に効く） */
function toInput(
  row: Prisma.SubscriptionContractGetPayload<Record<string, never>>,
  endedAt: string | null
): ContractInput {
  return {
    planId: row.planId,
    platformId: row.platformId,
    amount: Number(row.amount),
    currency: row.currency,
    baseAmount: row.baseAmount === null ? null : Number(row.baseAmount),
    cycle: row.cycle as ContractInput['cycle'],
    startedAt: utcDateToDay(row.startedAt),
    endedAt,
    note: row.note,
    source: row.source,
    externalRef: row.externalRef
  };
}

/** new: 案の値（人が直した値があればそれ）で契約を作り、決済を結ぶ */
async function applyNew(
  tx: Prisma.TransactionClient,
  platformId: number,
  proposal: Extract<PaymentProposal, { kind: 'new' }>,
  req: ImportProposalRequest
): Promise<ImportProposalResult> {
  if (!req.target)
    throw new HttpError(400, '契約の対象（プランかプラットフォーム）を指定してください');
  let subject: { planId: number } | { platformId: number };
  if ('collectedPlanId' in req.target) {
    // 事前に creatorId の有無は確認済み（サイトのプランの確定は反映まで同じトランザクション）
    subject = {
      planId: await resolveSitePlanId(tx, {
        collectedPlanId: req.target.collectedPlanId,
        creatorId: req.creatorId as number,
        platformId,
        payeeExternalId: req.payeeExternalId
      })
    };
  } else {
    subject = req.target;
  }
  const input = parseContractBody({
    ...subject,
    amount: req.amount ?? proposal.amount,
    currency: req.currency ?? proposal.currency,
    cycle: proposal.cycle,
    startedAt: req.startedAt ?? proposal.startedAt,
    endedAt:
      proposal.cycle === 'once' ? null : req.endedAt !== undefined ? req.endedAt : proposal.endedAt,
    source: 'inbox'
  });
  await assertContractIsPlaceable(tx, input);
  const contract = await tx.subscriptionContract.create({ data: buildContractData(input) });
  await tx.collectedPayment.updateMany({
    where: { id: { in: proposal.paymentIds }, platformId },
    data: { contractId: contract.id }
  });
  return { contractId: contract.id, linked: proposal.paymentIds.length };
}

/** extend / end: 契約の終わりを案の値にそろえる（置ける判定を通す）。extend は未取り込みの決済も結ぶ */
async function applyExisting(
  tx: Prisma.TransactionClient,
  platformId: number,
  proposal: Extract<PaymentProposal, { kind: 'extend' | 'end' }>
): Promise<ImportProposalResult> {
  const contract = await tx.subscriptionContract.findUnique({ where: { id: proposal.contractId } });
  if (!contract) throw new HttpError(404, '契約が見つかりません');
  const newEnd =
    proposal.kind === 'end'
      ? proposal.endedAt
      : proposal.endUpdate
        ? proposal.endUpdate.endedAt
        : undefined;
  if (newEnd !== undefined) {
    await assertContractIsPlaceable(tx, toInput(contract, newEnd), contract.id);
    await tx.subscriptionContract.update({
      where: { id: contract.id },
      data: { endedAt: newEnd === null ? null : dayToUtcDate(newEnd) }
    });
  }
  if (proposal.kind === 'end') return { contractId: contract.id, linked: 0 };
  await tx.collectedPayment.updateMany({
    where: { id: { in: proposal.paymentIds }, platformId },
    data: { contractId: contract.id }
  });
  return { contractId: contract.id, linked: proposal.paymentIds.length };
}

export async function importProposal(
  db: PrismaClient,
  req: ImportProposalRequest,
  today: string,
  dataDir: string
): Promise<ImportProposalResult> {
  const platformId = await resolvePlatformId(db, req.platform);
  if (req.kind !== 'new' && req.contractId === undefined) {
    throw new HttpError(400, 'extend / end には契約の ID が要ります');
  }
  if (
    req.kind !== 'new' &&
    (req.target ||
      req.startedAt ||
      req.endedAt !== undefined ||
      req.amount !== undefined ||
      req.currency)
  ) {
    throw new HttpError(400, '対象・期間・額の指定は new だけです');
  }
  const found = await db.collectedPayment.count({ where: { id: { in: req.paymentIds } } });
  if (found !== new Set(req.paymentIds).size) throw new HttpError(404, '決済が見つかりません');
  if (req.contractId !== undefined) {
    const contract = await db.subscriptionContract.findUnique({
      where: { id: req.contractId },
      select: { id: true }
    });
    if (!contract) throw new HttpError(404, '契約が見つかりません');
  }
  const sitePlan = req.target && 'collectedPlanId' in req.target ? req.target : null;
  if (sitePlan) {
    if (req.creatorId === undefined) throw new HttpError(400, SITE_PLAN_NEEDS_CREATOR);
    await assertSitePlanUsable(db, sitePlan.collectedPlanId, platformId, req.payeeExternalId);
  }
  if (req.creatorId !== undefined) {
    const creator = await db.creator.findUnique({
      where: { id: req.creatorId },
      select: { id: true }
    });
    if (!creator) throw new HttpError(404, 'クリエイターが見つかりません');
  }

  const { rows, proposals } = await buildPayeeProposals(db, platformId, req.payeeExternalId, today);
  if (rows.length === 0) throw new HttpError(404, '支払先の決済が見つかりません');
  const proposal = findProposal(proposals, req);
  if (!proposal) throw new HttpError(409, STALE_MESSAGE);

  const imported = await db.$transaction(async (tx) => {
    const result =
      proposal.kind === 'new'
        ? await applyNew(tx, platformId, proposal, req)
        : proposal.kind === 'review'
          ? null
          : await applyExisting(tx, platformId, proposal);
    if (result === null) throw new HttpError(409, STALE_MESSAGE);
    if (req.creatorId !== undefined) {
      await tx.collectedPayeeCreator.upsert({
        where: { platformId_payeeExternalId: { platformId, payeeExternalId: req.payeeExternalId } },
        create: { platformId, payeeExternalId: req.payeeExternalId, creatorId: req.creatorId },
        update: { creatorId: req.creatorId }
      });
    }
    return result;
  });
  // サイトのプランを選んだ確定は、反映までトランザクション内で済んでいる（sitePlanTarget.ts）。
  // 結んだ時点で受け皿の画像をバナーへ写すのはどちらも同じ
  if (req.creatorId !== undefined) {
    if (sitePlan) await syncBannersAfterImport(db, dataDir, req.creatorId);
    else await reflectPlansAfterImport(db, dataDir, req.creatorId);
  }
  // プロフィール（アイコン・カバー・リンク）は、サイトのプランを選んだ確定でも反映する
  if (req.creatorId !== undefined) await reflectProfilesAfterImport(db, dataDir, req.creatorId);
  return imported;
}

/**
 * クリエイターの対応を覚えたら、受け皿で待っていたプラン一覧を結び、結んだプランへ受け皿の画像を
 * バナーとして写す（`docs/inbox-extension.md` §18）。
 * 取り込みの**コミット後**に別トランザクションで行う: 反映が落ちても契約と決済の結びは残す
 * （取り込みを巻き込まない）。反映が落ちたらバナーも写さない（次の投函・確定でやり直す）。
 */
export async function reflectPlansAfterImport(
  db: PrismaClient,
  dataDir: string,
  creatorId: number
): Promise<void> {
  try {
    await db.$transaction((tx) => applyPlanReflection(tx, creatorId));
  } catch (err) {
    logger.warn('inbox/importProposal', 'Failed to apply plans (import succeeded)', {
      creatorId,
      error: String(err)
    });
    return;
  }
  await syncBannersAfterImport(db, dataDir, creatorId);
}

/** 結んだプランへ受け皿の画像を写す。コミット後に呼び、失敗しても取り込みは成功のまま */
export async function syncBannersAfterImport(
  db: PrismaClient,
  dataDir: string,
  creatorId: number
): Promise<void> {
  try {
    await syncPlanBanners(db, dataDir, { creatorId });
  } catch (err) {
    logger.warn('inbox/importProposal', 'Failed to copy plan banners (import succeeded)', {
      creatorId,
      error: String(err)
    });
  }
}

/**
 * クリエイターの対応を覚えたら、受け皿で待っていたプロフィール（アイコン・カバー・外部リンク）を
 * クリエイターへ反映する（`docs/inbox-extension.md` §20）。画像のファイル操作があるので
 * トランザクションの外（**コミット後**）で行い、失敗しても取り込みは成功のまま。
 */
export async function reflectProfilesAfterImport(
  db: PrismaClient,
  dataDir: string,
  creatorId: number
): Promise<void> {
  try {
    await reflectProfilesForCreator(db, dataDir, creatorId);
  } catch (err) {
    logger.warn('inbox/importProposal', 'Failed to apply the profile (import succeeded)', {
      creatorId,
      error: String(err)
    });
  }
}

import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolvePlatformId } from '../../helpers/inbox/resolvePlatformId';
import { resolvePayeeCreator } from '../../helpers/inbox/payments/payeeCreator';
import { buildPayeeProposals, labelContracts } from '../../helpers/inbox/payments/payeeProposals';
import type {
  PaymentProposalsResponse,
  PlanCandidateDto
} from '../../helpers/inbox/payments/paymentDtoTypes';
import { loadCollectedPlans } from '../../helpers/inbox/plans/collectedPlanDto';
import { toCalendarDay } from '../../helpers/stats/subscriptionBilling';
import { toAmount } from '../../helpers/stats/moneyAmount';
import { loadStatsSettings, toDayOptions } from '../stats/params';
import { toPaymentDto } from './payments';

/**
 * 決済の画面（§16）の右ペインのための読み出し（決済の額を返すので `money:read`。`apiScopeRules.ts`）。
 * 書き込みは無い（契約の作成・取り込みは別の口）。左ペインの支払先の一覧は `paymentPayees.ts`。
 *
 * - `GET /inbox/payments/proposals?platform=&payee=&creatorId=` … その支払先の全決済を畳んだ案と、契約・プランの候補
 */
export function registerPaymentProposalRoutes(router: Router, db: PrismaClient, dataDir: string) {
  router.get(
    '/inbox/payments/proposals',
    asyncHandler(async (req, res) => {
      const platformName = req.query.platform;
      const payee = req.query.payee;
      if (typeof platformName !== 'string' || platformName === '') {
        throw new HttpError(400, 'platform を指定してください');
      }
      if (typeof payee !== 'string' || payee === '') {
        throw new HttpError(400, 'payee を指定してください');
      }
      const platformId = await resolvePlatformId(db, platformName);
      const payeeExternalId = payee.normalize('NFC');
      const creatorOverride = await parseCreatorOverride(db, req.query.creatorId);

      const stats = await loadStatsSettings(dataDir);
      // 課金日はカレンダー日。日境界は潰し、設定のタイムゾーンだけ効かせる
      const today = toCalendarDay(new Date(), toDayOptions(stats));
      // 畳みには取り込み済み・skipped も含めた全決済を渡す（案づくりは importProposal と同じ関数）
      const { rows, contracts, proposals } = await buildPayeeProposals(
        db,
        platformId,
        payeeExternalId,
        today
      );

      const latest = rows[rows.length - 1];
      const { creator, match, candidates } = latest
        ? await resolvePayeeCreator(db, platformId, payeeExternalId, latest.payeeName)
        : { creator: null, match: null, candidates: [] };
      // 候補プランは、画面で選び直したクリエイターがあればそちらに結びつくものに差し替える。
      // 応答の creator / match は常に解決した値のまま（画面が「選んだ値」と比べて取り直すのでループしない）
      const plans = await loadPlanCandidates(db, creatorOverride ?? creator?.id ?? null);

      const body: PaymentProposalsResponse = {
        platform: platformName.normalize('NFC'),
        payee: latest ? { externalId: payeeExternalId, name: latest.payeeName } : null,
        today,
        creator,
        match,
        creatorCandidates: candidates,
        payments: rows.map(toPaymentDto),
        contracts: await labelContracts(db, contracts),
        proposals,
        plans,
        collectedPlans: await loadCollectedPlans(db, platformId, payeeExternalId)
      };
      res.json(body);
    })
  );
}

/** `?creatorId=` を読む。無ければ null、数値でなければ 400、存在しなければ 404 */
async function parseCreatorOverride(db: PrismaClient, raw: unknown): Promise<number | null> {
  if (raw === undefined || raw === '') return null;
  const id = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'creatorId が不正です');
  const creator = await db.creator.findUnique({ where: { id }, select: { id: true } });
  if (!creator) throw new HttpError(404, 'クリエイターが見つかりません');
  return id;
}

/**
 * 契約の候補になるプラン。**プランは作者（Creator）にだけ結びつき、プラットフォームの列を持たない**
 * ので、クリエイターが決まればそのクリエイターのプラン、決まらなければ全プランを返す。
 * プランは料金を持たない（額は契約にしか無い）ため、額は契約の額を `contractAmounts` で返し、
 * 「同じ額か」はカードごとに画面が判定する。並びは現行 → tier → 名前 → id（廃止済みは最後）。
 */
async function loadPlanCandidates(
  db: PrismaClient,
  creatorId: number | null
): Promise<PlanCandidateDto[]> {
  const plans = await db.subscriptionPlan.findMany({
    where: creatorId === null ? {} : { authorId: creatorId },
    // fee / currency は全体 omit で既定では取れない（money:read の口なので明示して取る）
    omit: { fee: false, currency: false },
    include: {
      contracts: { select: { amount: true, currency: true } },
      collectedPlan: { select: { supporting: true } }
    }
  });
  return plans
    .map((p) => ({
      id: p.id,
      name: p.name,
      tier: p.tier,
      authorId: p.authorId,
      archived: p.archivedAt !== null,
      contractAmounts: uniqueAmounts(p.contracts),
      fee: toAmount(p.fee),
      currency: p.currency,
      supporting: p.collectedPlan?.supporting ?? false
    }))
    .sort(
      (a, b) =>
        Number(a.archived) - Number(b.archived) ||
        a.tier - b.tier ||
        a.name.localeCompare(b.name) ||
        a.id - b.id
    );
}

function uniqueAmounts(contracts: { amount: unknown; currency: string }[]) {
  const seen = new Set<string>();
  const out: { amount: number; currency: string }[] = [];
  for (const c of contracts) {
    const key = `${c.currency}\u0000${Number(c.amount)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ amount: Number(c.amount), currency: c.currency });
  }
  return out;
}

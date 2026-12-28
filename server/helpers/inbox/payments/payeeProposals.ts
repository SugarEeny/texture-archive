import type { PrismaClient } from '../../prismaClient';
import type { PaymentContractDto } from './paymentDtoTypes';
import { utcDateToDay } from '../../../routes/subscriptionContractsDto';
import { PAYMENT_SELECT, type PaymentRow } from '../../../routes/inbox/payments';
import { isBillingPeriod, type BillingPeriod } from '../../subscriptionContracts/billingPeriod';
import { foldPayments } from './foldPayments';
import {
  planPaymentProposals,
  type PaymentProposal,
  type PlanContract,
  type PlanPayment
} from './planPaymentProposals';

/**
 * 1 支払先の決済と、結ばれている契約から、今の案を作り直す。**案づくりの入口はここ 1 か所**:
 * 案を見せる読み出し（`paymentProposals.ts`）と、案を確定する書き込み（`importProposal.ts`）が
 * 同じ関数を通るので、「見せた案」と「確かめる案」がずれない。
 *
 * 畳みには取り込み済み・skipped も含めた全決済を渡す（期間の始まりがずれないように）。
 * 日付はどちらも `utcDateToDay`（UTC 固定の DateTime → カレンダー日）で作る。
 */

export function toPlanPayment(row: PaymentRow): PlanPayment {
  return {
    id: row.id,
    paidDay: row.paidDay,
    paidAtMs: row.paidAt.getTime(),
    amount: Number(row.amount),
    currency: row.currency,
    contractId: row.contractId,
    skipped: row.skippedAt !== null
  };
}

interface ContractRow {
  id: number;
  cycle: string;
  startedAt: Date;
  endedAt: Date | null;
  amount: unknown;
  currency: string;
  planId: number | null;
  dismissedEndDay: string | null;
}

export function toPlanContract(row: ContractRow): PlanContract {
  return {
    id: row.id,
    cycle: row.cycle as PlanContract['cycle'],
    startedAt: utcDateToDay(row.startedAt),
    endedAt: row.endedAt === null ? null : utcDateToDay(row.endedAt),
    amount: Number(row.amount),
    currency: row.currency,
    planId: row.planId,
    dismissedEndDay: row.dismissedEndDay
  };
}

/** 決済の行（1 プラットフォームぶん）の請求の区切り。未知の値は rolling に倒す */
function billingPeriodOf(rows: PaymentRow[]): BillingPeriod {
  const value = rows[0]?.platform.billingPeriod;
  return isBillingPeriod(value) ? value : 'rolling';
}

export interface PayeeProposals {
  /** 支払先の全決済（決済日 → 決済時刻 → id の昇順） */
  rows: PaymentRow[];
  /** 決済が結ばれている契約（id 昇順） */
  contracts: PlanContract[];
  proposals: PaymentProposal[];
}

/**
 * 決済（1 支払先ぶん）と契約から案を作る純粋な部分。畳みには取り込み済み・skipped も含めた全決済を渡す。
 * 支払先の一覧は、全支払先ぶんを 1 回で引いてから支払先ごとにこれを呼ぶ（支払先ごとにクエリしない）。
 */
export function proposalsOf(
  rows: PaymentRow[],
  contracts: PlanContract[],
  today: string
): PaymentProposal[] {
  const payments = rows.map(toPlanPayment);
  // 1 グループ = 1 支払先 = 1 プラットフォーム。どの行も同じ方式を持つ（空なら既定の rolling）
  const billingPeriod = billingPeriodOf(rows);
  return planPaymentProposals({
    periods: foldPayments(payments, today, billingPeriod),
    payments,
    contracts,
    today,
    billingPeriod
  });
}

export async function buildPayeeProposals(
  db: PrismaClient,
  platformId: number,
  payeeExternalId: string,
  today: string
): Promise<PayeeProposals> {
  const rows = await db.collectedPayment.findMany({
    where: { platformId, payeeExternalId },
    select: PAYMENT_SELECT,
    orderBy: [{ paidDay: 'asc' }, { paidAt: 'asc' }, { id: 'asc' }]
  });
  const contracts = await findContracts(db, rows);
  return { rows, contracts, proposals: proposalsOf(rows, contracts, today) };
}

/** 決済が結ばれている契約（id 昇順）。複数の支払先の決済をまとめて渡してもよい */
export async function findContracts(db: PrismaClient, rows: PaymentRow[]): Promise<PlanContract[]> {
  const contractIds = [
    ...new Set(rows.flatMap((r) => (r.contractId === null ? [] : [r.contractId])))
  ];
  const contractRows = await db.subscriptionContract.findMany({
    where: { id: { in: contractIds } },
    orderBy: { id: 'asc' }
  });
  return contractRows.map(toPlanContract);
}

/** 契約の表示名。プランは作者名を前置しないとどの作家のプランか分からない（一覧の `targetName` と同じ規則） */
export async function labelContracts(
  db: PrismaClient,
  contracts: PlanContract[]
): Promise<PaymentContractDto[]> {
  const rows = await db.subscriptionContract.findMany({
    where: { id: { in: contracts.map((c) => c.id) } },
    select: {
      id: true,
      plan: {
        select: { name: true, author: { select: { name: true, distinguishingText: true } } }
      },
      platform: { select: { name: true } }
    }
  });
  const labels = new Map(
    rows.map((r) => {
      const dt = r.plan?.author.distinguishingText?.trim();
      const author = r.plan ? (dt ? `${r.plan.author.name}（${dt}）` : r.plan.author.name) : '';
      const label = r.plan ? `${author} / ${r.plan.name}` : (r.platform?.name ?? '(不明な契約)');
      return [r.id, label] as const;
    })
  );
  return contracts.map((c) => ({ ...c, label: labels.get(c.id) ?? '(不明な契約)' }));
}

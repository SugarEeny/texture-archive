/**
 * 畳んだ期間（`foldPayments` の出力）を、取り込み済みの契約と突き合わせて「人が確定する案」にする純粋関数
 * （docs/inbox-extension.md §16-4）。Prisma にも `Date` の日付メソッドにも依存しない。
 *
 * **畳みは取り込み済み・「取り込まない」印（skipped）の決済も含めた全決済に掛けた結果を受ける**。
 * 毎月 1 件ずつ増える運用で、取り込んだ分を除いて畳み直すと期間の始まりがずれるため。
 * skipped の決済は畳んだ**後**に案から除く（先に除くと、間の月が抜けて期間が割れる）。
 *
 * 期間ごとの分類（skipped を除いた決済で判断する）:
 * - 取り込み済みが無い → `new`（契約を作る案）
 * - 1 つの契約 C だけに取り込み済みで、未取り込みが残る → `extend`（未取り込みを C に結ぶ。
 *   C の終わりが期間の終わりと違えば `endUpdate` で更新する。「終了」と判定した契約が継続中へ戻る）
 * - 複数の契約にまたがる → `review`（生の決済を見せるだけ。自動の案は出さない）。
 *   ただし未取り込みの決済が 1 件も残っていなければ（残りが skipped だけ）出さない
 * - すべて取り込み済み → 出さない（手で直した契約の終わりを案で上書きしない）
 *
 * 止まった検知: 継続中（endedAt が null）の monthly 契約で、結ばれた決済の最後の月から算出した最後の日
 * （rolling: 契約の開始日のアンカーで `addMonthsClamped` した日の前日 / monthEnd: その月の月末。
 * `termLastDay`）が today より前なら `end` を出す
 * （最後の日が today 以降ならまだ有効なので出さない）。
 * 決済が 1 件も結ばれていない手入力の契約は対象外。同じ契約への `extend` があるときは出さない。
 * 人が見送った（`dismissedEndDay`）最後の日と同じときも出さない。
 * `endedAt` / `dismissedEndDay` はどちらも最後に有効な日（含む）。
 */
import type { BillingPeriod } from '../../subscriptionContracts/billingPeriod';
import { termLastDay } from './termLastDay';
import type { FoldedPeriod, FoldPayment } from './foldPayments';

export interface PlanPayment extends FoldPayment {
  /** 取り込み済みなら、その契約の id */
  contractId: number | null;
  /** 「取り込まない」印（skippedAt）が付いている */
  skipped: boolean;
}

/** 取り込み済みの契約の現在の値 */
export interface PlanContract {
  id: number;
  cycle: 'monthly' | 'yearly' | 'once';
  startedAt: string;
  endedAt: string | null;
  amount: number;
  currency: string;
  planId: number | null;
  /** 人が「継続のまま」にした終了の案の終わり（`YYYY-MM-DD`）。算出した終わりと同じなら end を出さない */
  dismissedEndDay: string | null;
}

interface ProposalBase {
  startedAt: string;
  amount: number;
  currency: string;
  paymentIds: number[];
}

export type PaymentProposal =
  | (ProposalBase & { kind: 'new'; cycle: 'once' })
  | (ProposalBase & { kind: 'new'; cycle: 'monthly'; endedAt: string | null })
  | (ProposalBase & {
      kind: 'extend';
      contractId: number;
      cycle: 'monthly';
      /** 期間の終わり（算出値） */
      endedAt: string | null;
      /** 契約の終わりを更新するときだけ。null は更新なし */
      endUpdate: { endedAt: string | null } | null;
    })
  | (ProposalBase & { kind: 'review'; contractIds: number[] })
  | (ProposalBase & {
      kind: 'end';
      contractId: number;
      cycle: 'monthly';
      /** 終了日を入れる案（= 算出した終わり） */
      endedAt: string;
    });

export interface PlanInput {
  periods: FoldedPeriod[];
  payments: PlanPayment[];
  contracts: PlanContract[];
  today: string;
  /** 決済の行のプラットフォームの請求の区切り。止まった検知の最後の日の決め方を選ぶ */
  billingPeriod: BillingPeriod;
}

const monthIdx = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
const KIND_ORDER = { new: 0, extend: 1, review: 2, end: 3 } as const;

function planPeriod(
  period: FoldedPeriod,
  byId: Map<number, PlanPayment>,
  contractById: Map<number, PlanContract>
): PaymentProposal | null {
  const active = period.paymentIds
    .map((id) => byId.get(id))
    .filter((p): p is PlanPayment => !!p && !p.skipped);
  if (active.length === 0) return null;
  const base = { startedAt: period.startedAt, amount: period.amount, currency: period.currency };
  const contractIds = [
    ...new Set(active.flatMap((p) => (p.contractId === null ? [] : [p.contractId])))
  ];
  const fresh = active.filter((p) => p.contractId === null).map((p) => p.id);

  if (contractIds.length >= 2) {
    // 未取り込みが 1 件も無い（残りが skipped だけ）なら、確認することが無い。すべて取り込み済みと同じ扱い
    if (fresh.length === 0) return null;
    return { kind: 'review', ...base, paymentIds: active.map((p) => p.id), contractIds };
  }
  if (contractIds.length === 0) {
    return period.cycle === 'once'
      ? { kind: 'new', cycle: 'once', ...base, paymentIds: fresh }
      : { kind: 'new', cycle: 'monthly', ...base, endedAt: period.endedAt, paymentIds: fresh };
  }
  const contract = contractById.get(contractIds[0]);
  if (fresh.length === 0 || period.cycle !== 'monthly' || !contract) return null;
  return {
    kind: 'extend',
    contractId: contract.id,
    cycle: 'monthly',
    ...base,
    startedAt: contract.startedAt,
    endedAt: period.endedAt,
    endUpdate: contract.endedAt === period.endedAt ? null : { endedAt: period.endedAt },
    paymentIds: fresh
  };
}

/** 継続中の契約の、結ばれた決済から算出した最後の日（含む）。手入力の契約（決済なし）は null */
function stoppedEnd(
  contract: PlanContract,
  linked: PlanPayment[],
  billingPeriod: BillingPeriod
): string | null {
  if (contract.endedAt !== null || contract.cycle !== 'monthly' || linked.length === 0) return null;
  const last = linked.reduce((a, b) => (a.paidDay >= b.paidDay ? a : b));
  const months = monthIdx(last.paidDay) - monthIdx(contract.startedAt) + 1;
  return termLastDay(billingPeriod, {
    startDay: contract.startedAt,
    lastPaidDay: last.paidDay,
    months
  });
}

export function planPaymentProposals({
  periods,
  payments,
  contracts,
  today,
  billingPeriod
}: PlanInput): PaymentProposal[] {
  const byId = new Map(payments.map((p) => [p.id, p]));
  const contractById = new Map(contracts.map((c) => [c.id, c]));
  const proposals = periods
    .map((period) => planPeriod(period, byId, contractById))
    .filter((p): p is PaymentProposal => p !== null);

  const extended = new Set(proposals.flatMap((p) => (p.kind === 'extend' ? [p.contractId] : [])));
  for (const contract of contracts) {
    if (extended.has(contract.id)) continue;
    const linked = payments
      .filter((p) => p.contractId === contract.id)
      .sort((a, b) => (a.paidDay < b.paidDay ? -1 : a.paidDay > b.paidDay ? 1 : a.id - b.id));
    const end = stoppedEnd(contract, linked, billingPeriod);
    // 見送った終わりと同じなら出さない。次の決済が結ばれて終わりが動けば、印は効かなくなる
    if (end === null || end >= today || end === contract.dismissedEndDay) continue;
    proposals.push({
      kind: 'end',
      contractId: contract.id,
      cycle: 'monthly',
      startedAt: contract.startedAt,
      endedAt: end,
      amount: contract.amount,
      currency: contract.currency,
      paymentIds: linked.map((p) => p.id)
    });
  }

  return proposals.sort(
    (a, b) =>
      (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0) ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      a.paymentIds[0] - b.paymentIds[0]
  );
}

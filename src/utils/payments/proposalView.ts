// 決済の取り込み画面（§16）の案のカードを、表示と確定の判定に使う純関数。
// 型はサーバーの境界中立なモジュールから `import type` する（写すと片方だけ増えて実機で落ちる）。

import type { PaymentProposal } from '../../../server/helpers/inbox/payments/planPaymentProposals';
import type { PaymentDto } from '../../../server/helpers/inbox/payments/paymentDtoTypes';
import { isValidPeriod } from '../../../server/helpers/subscriptionContracts/contractPeriod';
import { formatPriceWithCurrency } from '../formatPrice';

type PaymentLike = Pick<PaymentDto, 'id' | 'paidDay' | 'amount' | 'contractId'>;

/** 選んだプラン。master = 登録済みのプラン / site = サイトのプラン（拡張から届いた未登録のもの） */
export interface PlanChoice {
  source: 'master' | 'site';
  id: number;
}

/** React の key や選択の同一判定に使う文字列（例 `master:12`） */
export function planChoiceKey(c: PlanChoice): string {
  return `${c.source}:${c.id}`;
}

/** 確定の前に人が直せる値。無いものは案の値を使う（new のみ。extend / end は読むだけ） */
export interface ProposalDraft {
  plan: PlanChoice | null;
  startedAt?: string;
  /** null は継続中 */
  endedAt?: string | null;
  amount?: number;
}

const byNumber = (a: number, b: number) => a - b;

/** 案を同一視するキー（`kind:契約:昇順の決済 id`）。取り直した後も同じカードの下書きを引き継ぐ */
export function proposalKey(p: PaymentProposal): string {
  const contract =
    p.kind === 'review'
      ? [...p.contractIds].sort(byNumber).join('+')
      : p.kind === 'new'
        ? ''
        : String(p.contractId);
  return `${p.kind}:${contract}:${[...p.paymentIds].sort(byNumber).join(',')}`;
}

const TAGS = {
  new: '新規',
  once: '単発',
  extend: '既存の契約に追加',
  end: '終了日を入れる',
  review: '要確認'
} as const;

export function proposalTag(p: PaymentProposal): string {
  if (p.kind === 'new' && p.cycle === 'once') return TAGS.once;
  return TAGS[p.kind];
}

function paymentsOf(p: PaymentProposal, payments: readonly PaymentLike[]): PaymentLike[] {
  const wanted = new Set(p.paymentIds);
  return payments.filter((x) => wanted.has(x.id));
}

/** 案の決済のうち最後の決済日。見つからなければ null */
export function lastPaidDay(p: PaymentProposal, payments: readonly PaymentLike[]): string | null {
  const days = paymentsOf(p, payments).map((x) => x.paidDay);
  return days.length === 0 ? null : days.reduce((a, b) => (a >= b ? a : b));
}

/** 見出し。期間は `開始 〜 終わり`（終わりが無ければ「継続中」）、単発は日付 1 つ、要確認は月の範囲 */
export function proposalHeading(p: PaymentProposal, payments: readonly PaymentLike[]): string {
  if (p.kind === 'new' && p.cycle === 'once') return p.startedAt;
  if (p.kind === 'review') {
    const days = paymentsOf(p, payments)
      .map((x) => x.paidDay)
      .sort();
    const first = (days[0] ?? p.startedAt).slice(0, 7);
    const last = (days[days.length - 1] ?? p.startedAt).slice(0, 7);
    return `${first} 〜 ${last}`;
  }
  // end は「終了日を入れる」前の契約の期間（まだ継続中）を見出しにする
  const endedAt = p.kind === 'end' ? null : p.endedAt;
  return `${p.startedAt} 〜 ${endedAt ?? '継続中'}`;
}

/** 0 など既存の整形が null を返す金額も、落とさず通貨付きで出す */
function money(amount: number, currency: string): string {
  return formatPriceWithCurrency(amount, currency) ?? `${currency} ${amount}`;
}

/** 副題（`¥1,000 × 5 回 ・ 月額 ・ 合計 ¥5,000` など）。通貨の整形は `formatPriceWithCurrency` */
export function proposalSubtitle(p: PaymentProposal, payments: readonly PaymentLike[]): string {
  switch (p.kind) {
    case 'new':
      if (p.cycle === 'once') return `${money(p.amount, p.currency)} ・ 単発`;
      return `${money(p.amount, p.currency)} × ${p.paymentIds.length} 回 ・ 月額 ・ 合計 ${money(p.amount * p.paymentIds.length, p.currency)}`;
    case 'extend': {
      // 契約にすでに結ばれている決済 + 新しい決済 = 全体の回数
      const linked = payments.filter((x) => x.contractId === p.contractId).length;
      return `${money(p.amount, p.currency)} × ${linked + p.paymentIds.length} 回 ・ うち新しい決済 ${p.paymentIds.length} 件`;
    }
    case 'end': {
      const last = lastPaidDay(p, payments);
      return last ? `最後の決済は ${last}` : '決済が止まっている';
    }
    case 'review': {
      const amounts = new Set(paymentsOf(p, payments).map((x) => x.amount));
      return `決済 ${p.paymentIds.length} 件 ・ ${amounts.size > 1 ? '額が毎回ちがう' : '複数の契約にまたがる'}`;
    }
  }
}

/** 案に含まれる未取り込み（契約に結ばれていない）の決済 id。「取り込まない」に送る分（昇順） */
export function pendingPaymentIds(p: PaymentProposal, payments: readonly PaymentLike[]): number[] {
  return paymentsOf(p, payments)
    .filter((x) => x.contractId === null)
    .map((x) => x.id)
    .sort(byNumber);
}

function isRealDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/**
 * 確定できるか。new は**クリエイターが決まっている**こと（プランの候補はクリエイターのもの。決まっていない間は
 * 別人のプランを選べてしまう）と、プラン必須で、人が直した期間・額が妥当なこと（終わりは開始日以降（同じ日は 1 日の契約）。
 * 単発に終わりは無い）。extend / end はサーバーの案どおり（契約が決まっている）なので常に可。
 * review は自動の案が無いので確定できない。
 */
export function canConfirmProposal(
  p: PaymentProposal,
  draft: ProposalDraft,
  hasCreator: boolean
): boolean {
  if (p.kind === 'review') return false;
  if (p.kind !== 'new') return true;
  if (!hasCreator || draft.plan === null) return false;

  const startedAt = draft.startedAt ?? p.startedAt;
  if (!isRealDay(startedAt)) return false;
  const amount = draft.amount ?? p.amount;
  if (!Number.isInteger(amount) || amount < 0) return false;
  if (p.cycle === 'once') return true;

  const endedAt = draft.endedAt === undefined ? p.endedAt : draft.endedAt;
  if (endedAt === null) return true;
  return isRealDay(endedAt) && isValidPeriod(startedAt, endedAt);
}

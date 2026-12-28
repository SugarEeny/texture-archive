/**
 * 1 支払先ぶんの決済を、月額（`monthly`）の期間と単発（`once`）に畳む純粋関数
 * （docs/inbox-extension.md §16-4）。Prisma にも `Date` の日付メソッドにも依存しない。
 * 日付は `YYYY-MM-DD` の文字列と整数だけで扱う（本番 UTC・開発 JST でずれない。
 * `server/helpers/stats/**` と同じく eslint で日付メソッドを禁止している）。
 *
 * 規則:
 * 1. `(currency, amount)` ごとに分け、`(paidDay, paidAtMs, id)` で並べる
 * 2. 月が前の決済のちょうど翌月なら同じ期間を延ばす。同じ月の 2 件目は `once`。月が空いたら
 *    期間を閉じて新しく始める
 * 3. 期間の最後の日（含む）はプラットフォームの請求の区切り（`termLastDay`）で決める。
 *    rolling: `addMonthsClamped(開始日の日, 開始年, 開始月, 件数)` の前日（展開の規則と同じ。
 *    課金アンカーを保つので「最後の決済日 + 1 か月」にはしない）／ monthEnd: 最後の決済の月の月末
 * 4. 同じ通貨で、次の額の monthly の開始日 s が (最後の決済日, 自然な最後の日] の中にあれば、
 *    最後の日を s の前日に詰める
 * 5. 最後の日 >= today なら継続中（`endedAt: null`）。today より前に終わっていれば終了
 * 6. 1 件だけの期間は、同じ月に同じ支払先の別の額の決済があれば `once`（上乗せ・差額の可能性）、
 *    無ければ 1 か月の monthly
 *
 * 出力は開始日の昇順（同日なら monthly → once、さらに最初の決済 id）。
 */
import { dayBefore } from '../../subscriptionContracts/contractPeriod';
import type { BillingPeriod } from '../../subscriptionContracts/billingPeriod';
import { termLastDay } from './termLastDay';

export interface FoldPayment {
  id: number;
  /** 支払日のカレンダー日 `YYYY-MM-DD`（呼び出し側が `paidAt` のオフセットで丸める） */
  paidDay: string;
  paidAtMs: number;
  amount: number;
  currency: string;
}

export type FoldedPeriod =
  | {
      cycle: 'monthly';
      startedAt: string;
      /** 最後に有効な日（含む）。null は継続中 */
      endedAt: string | null;
      amount: number;
      currency: string;
      paymentIds: number[];
    }
  | {
      cycle: 'once';
      startedAt: string;
      amount: number;
      currency: string;
      paymentIds: [number];
    };

/** 連続する月の決済のまとまり（畳む途中の形） */
interface Run {
  amount: number;
  currency: string;
  payments: FoldPayment[];
}

const monthIdx = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;

function byPaidOrder(a: FoldPayment, b: FoldPayment): number {
  if (a.paidDay !== b.paidDay) return a.paidDay < b.paidDay ? -1 : 1;
  return a.paidAtMs - b.paidAtMs || a.id - b.id;
}

/** 1 つの `(currency, amount)` の決済を、連続する月の run と、同じ月の 2 件目以降（once）へ分ける */
function splitGroup(payments: FoldPayment[]): { runs: Run[]; extras: FoldPayment[] } {
  const runs: Run[] = [];
  const extras: FoldPayment[] = [];
  let current: Run | null = null;
  for (const p of [...payments].sort(byPaidOrder)) {
    const last: FoldPayment | undefined = current?.payments[current.payments.length - 1];
    const gap = last ? monthIdx(p.paidDay) - monthIdx(last.paidDay) : null;
    if (current && gap === 1) {
      current.payments.push(p);
    } else if (current && gap === 0) {
      extras.push(p);
    } else {
      current = { amount: p.amount, currency: p.currency, payments: [p] };
      runs.push(current);
    }
  }
  return { runs, extras };
}

const startOf = (run: Run) => run.payments[0].paidDay;
const lastOf = (run: Run) => run.payments[run.payments.length - 1].paidDay;

/** 区切りの方式で決めた、期間の自然な最後の日（含む） */
function lastDayOf(run: Run, billingPeriod: BillingPeriod): string {
  return termLastDay(billingPeriod, {
    startDay: startOf(run),
    lastPaidDay: lastOf(run),
    months: run.payments.length
  });
}

function once(p: FoldPayment): FoldedPeriod {
  return {
    cycle: 'once',
    startedAt: p.paidDay,
    amount: p.amount,
    currency: p.currency,
    paymentIds: [p.id]
  };
}

export function foldPayments(
  payments: FoldPayment[],
  today: string,
  billingPeriod: BillingPeriod
): FoldedPeriod[] {
  const groups = new Map<string, FoldPayment[]>();
  for (const p of payments) {
    const key = `${p.currency}\u0000${p.amount}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }

  const runs: Run[] = [];
  const extras: FoldPayment[] = [];
  for (const group of groups.values()) {
    const split = splitGroup(group);
    runs.push(...split.runs);
    extras.push(...split.extras);
  }

  // 1 件だけの run は、同じ月に別の額（別の群）の決済があれば once
  const monthlyRuns: Run[] = [];
  const onces: FoldPayment[] = [...extras];
  for (const run of runs) {
    const single = run.payments.length === 1;
    const month = startOf(run).slice(0, 7);
    const sameMonthOther =
      single &&
      payments.some(
        (p) =>
          p.paidDay.slice(0, 7) === month &&
          (p.amount !== run.amount || p.currency !== run.currency)
      );
    if (sameMonthOther) onces.push(run.payments[0]);
    else monthlyRuns.push(run);
  }

  const periods: FoldedPeriod[] = monthlyRuns.map((run) => {
    const naturalLast = lastDayOf(run, billingPeriod);
    let last = naturalLast;
    // 額が変わる境目の重なりを切る（同じ通貨の別の monthly が (最後の決済日, 自然な最後の日] の中で始まるなら詰める）
    for (const other of monthlyRuns) {
      if (other === run || other.currency !== run.currency) continue;
      const otherStart = startOf(other);
      if (otherStart > lastOf(run) && otherStart <= naturalLast && dayBefore(otherStart) < last) {
        last = dayBefore(otherStart);
      }
    }
    return {
      cycle: 'monthly',
      startedAt: startOf(run),
      endedAt: last >= today ? null : last,
      amount: run.amount,
      currency: run.currency,
      paymentIds: run.payments.map((p) => p.id)
    };
  });
  periods.push(...onces.map(once));

  return periods.sort(
    (a, b) =>
      (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0) ||
      (a.cycle === b.cycle ? 0 : a.cycle === 'monthly' ? -1 : 1) ||
      a.paymentIds[0] - b.paymentIds[0]
  );
}

/**
 * サブスク契約を「課金イベント」へ展開する純粋関数。DB にも Prisma 型にも依存しない。
 *
 * 現金主義を採る（課金日に満額をその月へ計上し、按分も日割りもしない）。実際の引き落としと
 * 一致するので、将来メールの支払通知を取り込んだときに 1:1 で照合できる。
 *
 * ## 契約日は「カレンダー日」であって instant ではない
 * `startedAt` / `endedAt` は `YYYY-MM-DD` の文字列として扱い、計算は**文字列と整数だけ**で行う。
 * `Date` の日付メソッド（`getDate` / `getMonth` / `getFullYear`）は使わない（`server/helpers/stats/**`
 * では eslint で禁止。本番 Docker は UTC・開発機は JST なので同じデータが 1 日ずれる）。
 *
 * ## 日境界（既定 JST 04:00）を課金日へ当ててはいけない
 * `toStatDay` の既定は 04:00 境界でシフトするため、契約開始 `2026-03-01T00:00+09:00` は
 * **`2026-02-28`** になる。すると課金アンカーが 28 日になり、初回課金月まで 2026-02 へずれて
 * 月次グラフが丸ごと 1 ヶ月手前に動く。日境界は「深夜 2 時の閲覧は前日扱い」という**閲覧
 * セッション**のための概念で、課金日というカレンダー上の事実に当てる理屈が無い。
 * そこで期間比較用の日文字列は {@link toCalendarDay}（`boundaryHour` を 0 で潰し TZ オフセット
 * だけ効かせる）で作る。副作用として購入 `PriceRecord` とは月バケットの境界が非対称になるが、
 * ずれるのは「毎月 1 日の 00:00〜04:00 に購入した記録」だけ（`moneySeries.ts` 冒頭も参照）。
 *
 * ## 期間は閉区間 [startedAt, endedAt]
 * `endedAt` は**最後に有効な日**で、その日ちょうどの課金は**立つ**。最後の日の翌日が課金日
 * なら立たない。開始日 == 最後の日の契約は 1 日の契約（課金日が開始日なので 1 回立つ）。
 * 月途中で解約しても直前の課金は満額のまま（日割りしない）。
 */
import { resolveRecordAmount } from './moneyAmount';
import { toStatDay, type StatDayOptions } from './dayBoundary';
import { monthIndex } from './moneySeries';

/**
 * 1 契約あたりの課金イベント数の上限（= 100 年分の月次。`MAX_FILLED_MONTHS` と同値・同趣旨）。
 *
 * 日付の打ち間違い（開始が西暦 1000 年等）1 件で数万要素の配列を返さないための保険。
 */
export const MAX_BILLING_EVENTS_PER_CONTRACT = 1200;

/** 課金周期。`once` はバックナンバー一括購入・支援の上乗せの受け皿 */
export type BillingCycle = 'monthly' | 'yearly' | 'once';

/** 金額の解決に必要な部分だけ（{@link resolveContractAmount} 用の narrow） */
export interface BillingAmountFields {
  /** 1 回の課金額（満額）。按分しない */
  amount: number | null;
  currency: string;
  /** 記録時点の基準通貨換算額 */
  baseAmount: number | null;
  baseCurrency: string;
}

/**
 * 課金イベントの展開に要る契約の最小フィールド。
 * **Prisma 型に依存しない**（`Decimal` は読んだ直後に number へ落として渡すこと）。
 */
export interface BillingContract extends BillingAmountFields {
  /** 契約開始のカレンダー日 `YYYY-MM-DD` */
  startedAt: string;
  /** 最後に有効な日（含む）`YYYY-MM-DD`。null は継続中 */
  endedAt: string | null;
  cycle: BillingCycle;
}

/**
 * 契約 1 件の金額を基準通貨で解決する。解決できなければ null。
 *
 * `PriceRecord` の {@link resolveRecordAmount} を**アダプタで呼ぶ**（規則を写経しない）。
 * 契約の `amount` は価格の `price` と同じ役回りなのでそこへ差し込むだけでよい。片方だけ
 * 通貨規則が変わると、支出の合計とサブスクの内訳が静かに食い違う。
 */
export function resolveContractAmount(contract: BillingAmountFields): number | null {
  return resolveRecordAmount({
    price: contract.amount,
    currency: contract.currency,
    baseAmount: contract.baseAmount,
    baseCurrency: contract.baseCurrency
  });
}

/** 各月の日数（平年）。2 月だけうるう年判定で差し替える */
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 月の日数。`month` は 1〜12 */
export function daysInMonth(year: number, month: number): number {
  if (month === 2 && isLeapYear(year)) return 29;
  return DAYS_IN_MONTH[month - 1];
}

/**
 * アンカー日を保持したまま `n` ヶ月後の課金日を返す。
 *
 * **クランプは日だけを動かし月は動かさない**。毎回「前回の課金日に 1 ヶ月足す」と
 * 1/31 → 2/28 → **3/28** と縮んでいくが、正しくは 1/31 → 2/28 → **3/31**（アンカーの 31 は
 * 短い月で一時的に潰れるだけで失われない）。
 *
 * 月が動かないおかげで `monthIndex(charge_k) = monthIndex(start) + k * step` が厳密に成立し、
 * 期間の先頭 / 末尾に当たる `k` を O(1) で求められる（1970 年から 1 ヶ月ずつ回さずに済む）。
 */
export function addMonthsClamped(
  anchorDay: number,
  startYear: number,
  startMonth: number,
  n: number
): string {
  const index = startYear * 12 + (startMonth - 1) + n;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const day = Math.min(anchorDay, daysInMonth(year, month));
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * カレンダー日を UTC 正午基準の ms へ。**日数の差を取るためだけ**に使う。
 *
 * `Date.UTC` は TZ に依存しない（禁止されているのはローカル時刻を読む `getDate` 等）。
 */
function dayToUtcMs(day: string): number {
  return Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
}

/** カレンダー日 `from` から `to` までの日数。`to` が過去なら負 */
export function daysBetween(from: string, to: string): number {
  return Math.round((dayToUtcMs(to) - dayToUtcMs(from)) / 86_400_000);
}

/** カレンダー日 `from` から `to` までの月数（日は見ない）。放置判定の「継続月数」用 */
export function monthsBetween(from: string, to: string): number {
  return monthIndex(to) - monthIndex(from);
}

/**
 * instant を**カレンダー日**（`YYYY-MM-DD`）へ落とす。TZ オフセットだけ効かせ、日境界は潰す。
 *
 * 課金日の比較に `toStatDay` の既定（04:00 境界）を使うと課金月が 1 ヶ月ずれる（冒頭参照）。
 */
export function toCalendarDay(instant: Date, dayOptions: StatDayOptions): string {
  return toStatDay(instant.getTime(), { ...dayOptions, boundaryHour: 0 });
}

/** 課金 1 回。金額は基準通貨で解決済みの満額 */
export interface BillingEvent {
  /** `YYYY-MM`。課金日をそのまま切ったもの（日境界のシフトは掛けない） */
  month: string;
  /** 課金日 `YYYY-MM-DD` */
  day: string;
  amount: number;
}

export interface BillingWindow {
  /** 集計期間の開始 */
  from: Date;
  /** 集計期間の終了。「全期間」は西暦 9999 年のセンチネルで来る */
  to: Date;
  /**
   * 「今日」。**必ず引数で受ける**（プロセス時刻を直接読まない）。
   * テスト可能にするためであると同時に、60 秒キャッシュの外から渡して未来のイベントを
   * 焼き付けないため。
   */
  now: Date;
  dayOptions: StatDayOptions;
}

/**
 * 契約 1 件を課金イベント列（課金日の昇順）へ展開する。
 *
 * 金額が解決できない契約（USD なのに換算額が無い等）は**丸ごと落とす**（合計からも件数からも）。
 * 0 円として数えると平均額もランニングコストも壊れる。
 */
export function expandBillingEvents(
  contract: BillingContract,
  window: BillingWindow
): BillingEvent[] {
  const amount = resolveContractAmount(contract);
  if (amount === null) return [];

  const fromDay = toCalendarDay(window.from, window.dayOptions);
  const nowDay = toCalendarDay(window.now, window.dayOptions);
  const requestedToDay = toCalendarDay(window.to, window.dayOptions);
  // `to` は「全期間」だと 9999-12-31 で来る。now でクランプしないと継続中の monthly 契約が
  // 約 96,000 件のイベントを生む。`YYYY-MM-DD` は辞書順がそのまま時系列順なので文字列比較でよい
  const toDay = requestedToDay < nowDay ? requestedToDay : nowDay;

  const startDay = contract.startedAt;
  const lastDay = contract.endedAt;

  if (contract.cycle === 'once') {
    if (startDay < fromDay || startDay > toDay) return [];
    // once に endedAt は zod で禁止しているが、来ても閉区間の約束は同じに保つ
    if (lastDay !== null && startDay > lastDay) return [];
    return [{ month: startDay.slice(0, 7), day: startDay, amount }];
  }

  const startYear = Number(startDay.slice(0, 4));
  const startMonth = Number(startDay.slice(5, 7));
  const anchorDay = Number(startDay.slice(8, 10));
  const startIdx = monthIndex(startDay);
  const step = contract.cycle === 'yearly' ? 12 : 1;

  // 月が動かない（クランプは日だけ）ので monthIndex(charge_k) = startIdx + k * step が厳密に
  // 成立する。おかげで期間の先頭・末尾に当たる k を O(1) で求められ、1970 年から回さずに済む
  const kLo = Math.max(0, Math.ceil((monthIndex(fromDay) - startIdx) / step));
  let kHi = Math.floor((monthIndex(toDay) - startIdx) / step);
  if (lastDay !== null) kHi = Math.min(kHi, Math.floor((monthIndex(lastDay) - startIdx) / step));

  const events: BillingEvent[] = [];
  for (let k = kLo; k <= kHi; k++) {
    if (events.length >= MAX_BILLING_EVENTS_PER_CONTRACT) break;
    const day = addMonthsClamped(anchorDay, startYear, startMonth, k * step);
    // 境界の月でだけ効く（kLo/kHi は月の粒度までしか絞れないため）
    if (day < fromDay || day > toDay) continue;
    // 閉区間 [startedAt, endedAt]。最後の日を過ぎた課金は立てない（最後の日ちょうどは立てる）
    if (lastDay !== null && day > lastDay) continue;
    events.push({ month: day.slice(0, 7), day, amount });
  }
  return events;
}

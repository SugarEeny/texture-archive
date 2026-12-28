/**
 * サブスク契約の指標（固定費 / 対象別コスパ / 放置検知 / 契約タイムライン）を組み立てる純粋関数。
 *
 * `aggregateMoney.ts` と同じ流儀で DB には触らず、呼び出し側が `findMany` で取った最小
 * フィールドの配列だけを受ける（Map を1回作って畳む。ループ内 `find` は禁止）。
 *
 * ## 金額は契約単位であって作品単位ではない
 * 「1回の支払い → N 作品」である限り作品への按分は必ず嘘になるので、**按分は一切しない**。
 * その代わりに対象（プラン / プラットフォーム）単位のコスパを出す。
 *
 * ## 期間に依存する指標としない指標がある
 * - `total` / `events` / `costPerHour.amount` は**要求された期間**の課金だけを見る
 * - `running` / `dormant` は「今どうなっているか」を示す指標なので**常に `now` 基準**で、
 *   期間フィルタで値が変わらない（「先月だけ表示」にしたら固定費が消えるのは意味が通らない）
 *
 * ## コスパの分母
 * プラットフォーム定額の分母は **その platform かつ `ContentSubscription` を持つ作品だけ**に限る。
 * 同じ platform で*買った*作品の閲覧まで混ぜると、定額サービスの元が取れているように見えてしまう。
 */
import type { StatDayOptions } from './dayBoundary';
import {
  daysBetween,
  expandBillingEvents,
  monthsBetween,
  resolveContractAmount,
  toCalendarDay,
  type BillingContract,
  type BillingCycle,
  type BillingEvent
} from './subscriptionBilling';
import {
  buildTargetContents,
  buildTargetResolver,
  lastDayOf,
  targetKey,
  viewedMsOf,
  type ContractTargetFields,
  type ContractTargetKind,
  type ResolvedTarget,
  type SubscriptionContentRow,
  type SubscriptionMaster,
  type TargetContents
} from './subscriptionTargets';

// 対象の解決と作品の紐付けは `subscriptionTargets.ts` の責務。
// 型は本モジュールの入出力に現れるので再 export する
export type {
  ContractTargetKind,
  SubscriptionContentRow,
  SubscriptionMaster
} from './subscriptionTargets';

/** 集計に必要な契約の最小フィールド。金額は number へ正規化済みのもの */
export interface SubscriptionContractRow extends BillingContract, ContractTargetFields {
  id: number;
}

export interface SubscriptionRunning {
  /** 継続中 かつ `cycle≠once` の月額換算合計（yearly は 1/12） */
  monthlyAmount: number;
  /** `monthlyAmount * 12` */
  yearlyAmount: number;
  activeCount: number;
}

export interface AggregateSubscriptionInput {
  contracts: SubscriptionContractRow[];
  /** 蔵書行。コスパ・放置検知で「その対象由来の作品」を引くために使う */
  contents: SubscriptionContentRow[];
  plans: SubscriptionMaster[];
  platforms: SubscriptionMaster[];
  /** root content id → 閲覧時間（**全期間**）。作品別コスパと同じ非対称を踏襲する */
  viewedMsByRootId: Map<number, number>;
  /** root content id → 最終閲覧日時（全期間）。放置判定に使う */
  lastViewedAtByRootId: Map<number, Date>;
  /** content id → 最終取得日時。閲覧が無くても取得が続いていれば放置ではない */
  lastAcquiredAtByContentId: Map<number, Date>;
  /** これだけの日数、取得も閲覧も無ければ放置とみなす（設定値・既定 90） */
  idleDays: number;
  /** 集計期間。課金イベントの絞り込みにだけ効く */
  from: Date;
  to: Date;
  /** 「今日」。キャッシュの外から渡す（未来の課金を焼き付けないため） */
  now: Date;
  dayOptions: StatDayOptions;
}

/**
 * 対象（プラン / プラットフォーム）単位のコスパ。
 * 作品ごとの按分をしない代わりにこれを出す（按分より正直な数字になる）。
 */
export interface SubscriptionCostEntry {
  targetKind: ContractTargetKind;
  targetId: number;
  name: string;
  /** その対象への支払総額（期間内） */
  amount: number;
  /** その対象由来の作品の総閲覧時間（**全期間**） */
  viewedMs: number;
  yenPerHour: number;
}

/** 支払いは続いているが新規取得も閲覧も無い対象。金銭統計で唯一「行動を促す」指標 */
export interface DormantSubscription {
  targetKind: ContractTargetKind;
  targetId: number;
  name: string;
  /** 継続中契約の月額換算（yearly は 1/12） */
  monthlyAmount: number;
  /** 契約が続いている月数 */
  monthsActive: number;
  /** **これまでに**その対象へ払った総額（期間で切らない） */
  totalPaid: number;
  /** `YYYY-MM-DD`。一度も取得していなければ null */
  lastAcquiredAt: string | null;
  /** `YYYY-MM-DD`。一度も閲覧していなければ null */
  lastViewedAt: string | null;
}

/** 契約タイムライン（ガント）の1本。再契約の間隔が見える */
export interface ContractSpan {
  targetKind: ContractTargetKind;
  targetId: number;
  name: string;
  /** `YYYY-MM` */
  startMonth: string;
  /** `YYYY-MM`。null = 継続中 */
  endMonth: string | null;
  amount: number;
  cycle: BillingCycle;
}

export interface AggregateSubscriptionResult {
  /** 期間内のサブスク支出の総額 */
  total: number;
  /**
   * 期間内の課金イベント（課金日の昇順）。月次系列へ合流させるために返す。
   * 合計を呼び出し側で足し直さずに済むよう {@link total} も併せて返している。
   */
  events: BillingEvent[];
  running: SubscriptionRunning;
  /** 円/時間の昇順（コスパが良い順）。末尾を取れば「高くついた対象」になる */
  costPerHour: SubscriptionCostEntry[];
  /** 月額の降順（解約の効果が大きい順） */
  dormant: DormantSubscription[];
  /** 開始月の昇順。同じ月なら契約 id の昇順 */
  timeline: ContractSpan[];
}

/** 月額換算。yearly は 1/12、once は固定費ではないので対象外 */
function monthlyRateOf(cycle: BillingCycle, amount: number): number {
  return cycle === 'yearly' ? amount / 12 : amount;
}

/**
 * 展開の起点。`STATS_PERIOD_START` と同じ 1970 年で、これより前の課金は無かったことにする
 * （開始日の打ち間違いで数万件のイベントが出るのを防ぐ）。
 */
const BILLING_EPOCH = new Date('1970-01-01T00:00:00.000Z');

/** 契約1件を展開した結果。指標ごとに期間の見方が違うので両方持つ */
interface ContractBilling {
  contract: SubscriptionContractRow;
  /** 基準通貨で解決済みの1回あたりの金額 */
  amount: number;
  /** `now` までの全期間の課金。放置検知の「これまでに払った総額」に使う */
  lifetime: BillingEvent[];
  /** 要求された期間の課金。総額・月次・コスパに使う */
  period: BillingEvent[];
}

/**
 * 契約を1回だけ展開し、全期間と要求期間の2つの見方を作る。
 *
 * 全期間で展開してから期間で絞るのは、`dormant` の「これまでに払った総額」が
 * 期間フィルタで変わってはいけないため（現在の状態を示す指標）。展開自体は
 * `now` でクランプされるので未来には伸びない。
 */
function expandContracts(input: AggregateSubscriptionInput): ContractBilling[] {
  const nowDay = toCalendarDay(input.now, input.dayOptions);
  const fromDay = toCalendarDay(input.from, input.dayOptions);
  const requestedToDay = toCalendarDay(input.to, input.dayOptions);
  const toDay = requestedToDay < nowDay ? requestedToDay : nowDay;

  const out: ContractBilling[] = [];
  for (const contract of input.contracts) {
    const amount = resolveContractAmount(contract);
    // 金額が解決できない契約は丸ごと落とす（0 円として数えると平均もランニングコストも壊れる）
    if (amount === null) continue;
    const lifetime = expandBillingEvents(contract, {
      from: BILLING_EPOCH,
      to: input.now,
      now: input.now,
      dayOptions: input.dayOptions
    });
    const period = lifetime.filter((e) => e.day >= fromDay && e.day <= toDay);
    out.push({ contract, amount, lifetime, period });
  }
  return out;
}

const HOUR_MS = 3_600_000;

function buildCostPerHour(
  input: AggregateSubscriptionInput,
  billings: ContractBilling[],
  resolve: (contract: SubscriptionContractRow) => ResolvedTarget | null,
  targetContents: Map<string, TargetContents>
): SubscriptionCostEntry[] {
  const targets = new Map<string, ResolvedTarget>();
  const amountByTarget = new Map<string, number>();

  for (const billing of billings) {
    const target = resolve(billing.contract);
    if (target === null) continue;
    const key = targetKey(target.kind, target.id);
    targets.set(key, target);
    // 同じ対象への再契約は 1 本にまとめる（別々に出すと「どちらが今の契約か」が読めない）
    const paid = billing.period.reduce((sum, e) => sum + e.amount, 0);
    amountByTarget.set(key, (amountByTarget.get(key) ?? 0) + paid);
  }

  const out: SubscriptionCostEntry[] = [];
  for (const [key, target] of targets) {
    const amount = amountByTarget.get(key) ?? 0;
    // 期間内に 1 円も払っていない対象はこの期間のコスパを持たない
    if (amount <= 0) continue;
    const viewedMs = viewedMsOf(targetContents.get(key), input.viewedMsByRootId);
    // 未閲覧・0ms は 0 除算で Infinity になりランキング上位を占拠する
    if (viewedMs <= 0) continue;
    out.push({
      targetKind: target.kind,
      targetId: target.id,
      name: target.name,
      amount,
      viewedMs,
      yenPerHour: amount / (viewedMs / HOUR_MS)
    });
  }
  return out.sort((a, b) => a.yenPerHour - b.yenPerHour || a.targetId - b.targetId);
}

/** 対象ごとに畳んだ放置判定の材料 */
interface DormantAccumulator {
  target: ResolvedTarget;
  /** 継続中契約の月額換算合計。0 なら継続中の支払いが無い */
  monthlyAmount: number;
  /** 継続中契約のうち最も古い開始日。猶予判定と継続月数に使う */
  activeSince: string | null;
  /** その対象へこれまでに払った総額（解約済み契約も含む） */
  totalPaid: number;
}

/**
 * 放置サブスクの検知。**支払いは続いているのに取得も閲覧も無い**対象を挙げる。
 *
 * `running` と同じく「今どうなっているか」の指標なので、要求された期間ではなく常に `now`
 * 基準で判定し、`totalPaid` も期間で切らない（「先月だけ表示」にしたら放置判定が消えるのは
 * 意味が通らない）。
 *
 * 契約自体がしきい値より新しい対象は挙げない。入ったばかりの契約を「放置」と言われても
 * 解約判断の材料にならないため。
 */
function buildDormant(
  input: AggregateSubscriptionInput,
  billings: ContractBilling[],
  resolve: (contract: SubscriptionContractRow) => ResolvedTarget | null,
  targetContents: Map<string, TargetContents>
): DormantSubscription[] {
  const nowDay = toCalendarDay(input.now, input.dayOptions);
  const acc = new Map<string, DormantAccumulator>();

  for (const billing of billings) {
    const target = resolve(billing.contract);
    if (target === null) continue;
    const key = targetKey(target.kind, target.id);
    const cur = acc.get(key) ?? { target, monthlyAmount: 0, activeSince: null, totalPaid: 0 };
    cur.totalPaid += billing.lifetime.reduce((sum, e) => sum + e.amount, 0);

    const { contract } = billing;
    const isRunning =
      contract.endedAt === null && contract.cycle !== 'once' && contract.startedAt <= nowDay;
    if (isRunning) {
      cur.monthlyAmount += monthlyRateOf(contract.cycle, billing.amount);
      if (cur.activeSince === null || contract.startedAt < cur.activeSince) {
        cur.activeSince = contract.startedAt;
      }
    }
    acc.set(key, cur);
  }

  const out: DormantSubscription[] = [];

  for (const [key, entry] of acc) {
    // 継続中の支払いが無いなら「解約し忘れ」ではない
    if (entry.activeSince === null) continue;
    if (daysBetween(entry.activeSince, nowDay) < input.idleDays) continue;

    const contents = targetContents.get(key);
    const lastAcquiredAt = lastDayOf(
      contents?.contentIds,
      input.lastAcquiredAtByContentId,
      input.dayOptions
    );
    const lastViewedAt = lastDayOf(contents?.rootIds, input.lastViewedAtByRootId, input.dayOptions);

    // 取得と閲覧のどちらかが新しければ、支払いの理由はまだ生きている
    const lastActivity = maxDay(lastAcquiredAt, lastViewedAt);
    if (lastActivity !== null && daysBetween(lastActivity, nowDay) < input.idleDays) continue;

    out.push({
      targetKind: entry.target.kind,
      targetId: entry.target.id,
      name: entry.target.name,
      monthlyAmount: entry.monthlyAmount,
      monthsActive: monthsBetween(entry.activeSince, nowDay),
      totalPaid: entry.totalPaid,
      lastAcquiredAt,
      lastViewedAt
    });
  }
  return out.sort((a, b) => b.monthlyAmount - a.monthlyAmount || a.targetId - b.targetId);
}

function maxDay(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a > b ? a : b;
}

function buildTimeline(
  billings: ContractBilling[],
  resolve: (contract: SubscriptionContractRow) => ResolvedTarget | null
): ContractSpan[] {
  const rows: { id: number; span: ContractSpan }[] = [];
  for (const billing of billings) {
    const target = resolve(billing.contract);
    if (target === null) continue;
    rows.push({
      id: billing.contract.id,
      span: {
        targetKind: target.kind,
        targetId: target.id,
        name: target.name,
        startMonth: billing.contract.startedAt.slice(0, 7),
        // endedAt は最後の日（含む）なので、その月が帯の終わり
        endMonth: billing.contract.endedAt?.slice(0, 7) ?? null,
        amount: billing.amount,
        cycle: billing.contract.cycle
      }
    });
  }
  return rows
    .sort((a, b) => a.span.startMonth.localeCompare(b.span.startMonth) || a.id - b.id)
    .map((r) => r.span);
}

export function aggregateSubscription(
  input: AggregateSubscriptionInput
): AggregateSubscriptionResult {
  const billings = expandContracts(input);
  const resolve = buildTargetResolver(input.plans, input.platforms);
  // 蔵書全件の走査と Set 構築なので、コスパと放置検知で使い回す（各指標で作り直さない）
  const targetContents = buildTargetContents(input.contents);

  // 日の昇順。同じ日は契約の並び順のまま（Array.prototype.sort は安定）
  const events = billings
    .flatMap((b) => b.period)
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const total = events.reduce((sum, e) => sum + e.amount, 0);

  return {
    total,
    events,
    running: buildRunning(input),
    costPerHour: buildCostPerHour(input, billings, resolve, targetContents),
    dormant: buildDormant(input, billings, resolve, targetContents),
    timeline: buildTimeline(billings, resolve)
  };
}

/**
 * 継続中サブスクの固定費。**過去の集計ではなく「今後いくら出ていくか」**を示すので、
 * 要求された期間ではなく常に `now` 基準で判定する。
 */
function buildRunning(input: AggregateSubscriptionInput): SubscriptionRunning {
  const nowDay = toCalendarDay(input.now, input.dayOptions);
  let monthlyAmount = 0;
  let activeCount = 0;

  for (const contract of input.contracts) {
    if (contract.endedAt !== null) continue;
    if (contract.cycle === 'once') continue;
    // 未来開始の契約はまだ 1 円も出ていない
    if (contract.startedAt > nowDay) continue;
    const amount = resolveContractAmount(contract);
    if (amount === null) continue;
    monthlyAmount += monthlyRateOf(contract.cycle, amount);
    activeCount++;
  }

  return { monthlyAmount, yearlyAmount: monthlyAmount * 12, activeCount };
}

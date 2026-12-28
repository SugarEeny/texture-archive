/**
 * 金銭側の集計（支出の推移 / セール節約額 / 積読金額 / 円時間コスパ / 出版社・作家別シェア）。
 *
 * `server/helpers/storage/usage/aggregate.ts` と同じ流儀の純粋関数。DB には触らず、
 * 呼び出し側が `findMany` で取った最小フィールドの配列だけを受ける（Map を1回作って畳む。
 * ループ内 `find` は禁止）。
 *
 * ## 金額の解決
 * `Decimal` の扱いと通貨の解決規則は `moneyAmount.ts` の責務（サブスク契約の課金額と共有する）。
 * 集計層より奥に `Decimal` を入れないため、入力型は `number | null` に固定し、変換は
 * 呼び出し側（`findMany` の直後）が {@link toAmount} で行う。
 *
 * ## 可視性
 * storage と同じ「合計は全体値・一覧だけ絞る」。入力を `rows` 系と `visibleIds` に分離し、
 * **タイトルを返す配列（コスパランキング）だけ** `visibleIds` と `deletedAt` で絞る。
 */
import { toStatMonth, type StatDayOptions } from './dayBoundary';
import { toAmount, resolveRecordAmount, type MoneyAmountFields } from './moneyAmount';
import {
  addSpending,
  buildMonthlySpending,
  buildYearly,
  type MonthlySpendingPoint,
  type MonthlySpending,
  type SpendingBreakdown,
  type YearlySpendingPoint
} from './moneySeries';
import {
  aggregateSubscription,
  type AggregateSubscriptionInput,
  type AggregateSubscriptionResult
} from './aggregateSubscription';
import type { SubscriptionContentRow } from './subscriptionTargets';

// 金額の解決（`moneyAmount.ts`）と月次系列の組み立て（`moneySeries.ts`）は、どちらも
// サブスク契約側と共有するために切り出してある。**本モジュールの公開シグネチャの一部**
// なので再 export し、既存の import 元を変えさせない
export { toAmount, resolveRecordAmount };
export type { DecimalLike, MoneyAmountFields } from './moneyAmount';
export type { MonthlySpending };

const HOUR_MS = 3_600_000;

/** 集計に必要な PriceRecord の最小フィールド。金額は {@link toAmount} で正規化済みのもの */
export interface MoneyPriceRow extends MoneyAmountFields {
  /** 価格が付いた作品 id。バリアントに付いていれば集計時に本体へ畳む */
  contentId: number;
  /** `'paid'`（実支払）| `'list'`（定価）。それ以外は無視する */
  priceType: string;
  acquiredAt: Date;
}

/**
 * 集計に必要な Content の最小フィールド。
 *
 * サブスク側（`subscriptionTargets.ts`）が要る 3 列も持たせて **1 本の配列で両方を賄う**
 * （同じ蔵書を2度読む・2度整形する理由が無い）。
 */
export interface MoneyContentRow extends SubscriptionContentRow {
  id: number;
  title: string;
  parentContentId: number | null;
  deletedAt: Date | null;
  /** `ContentPurchase.publisherId`。購入以外・未設定は null */
  publisherId: number | null;
  /** 重複除去済みの作家 id（`resolveContentCreatorIds` 相当）。3経路 OR の単純加算をしない */
  creatorIds: number[];
}

export interface MoneyMaster {
  id: number;
  name: string;
}

export interface AggregateMoneyInput {
  /** 期間で絞った PriceRecord。金額は number へ正規化済み */
  priceRows: MoneyPriceRow[];
  /** 蔵書行。論理削除済みも含めてよい（合計には算入し、タイトルを伴う出力からは除外する） */
  contents: MoneyContentRow[];
  /** 視聴制限で見える作品の id。null は制限なし */
  visibleIds: Set<number> | null;
  /**
   * 一度でも閲覧された root content id。積読判定に使う。
   * 閲覧時間 0 のセッションも「閲覧した」に含める（`viewedMsByRootId` とは別物）
   */
  viewedRootIds: Set<number>;
  /** root content id → 閲覧時間（ms）。コスパ算出用 */
  viewedMsByRootId: Map<number, number>;
  /** 出版社マスタ全件。支出 0 の出版社も欠落させないために全件受ける */
  publishers: MoneyMaster[];
  /** 作家マスタ全件。同上 */
  creators: MoneyMaster[];
  /** 月バケットの境界。プロセス TZ に依存させないため必ず引数で受ける */
  dayOptions: StatDayOptions;
  /**
   * サブスク側の入力。**null なら購入だけの集計**（従来の挙動）になる。
   * `contents` / `viewedMsByRootId` / `dayOptions` は購入側と共有するのでここには持たない。
   */
  subscription: MoneySubscriptionInput | null;
}

/** サブスクの集計に追加で要る入力。購入側と重複する分は {@link AggregateMoneyInput} から渡す */
export type MoneySubscriptionInput = Omit<
  AggregateSubscriptionInput,
  'contents' | 'viewedMsByRootId' | 'dayOptions'
>;

export interface SavingsSummary {
  /** 定価の合計（実支払と比較できた作品のみ） */
  listTotal: number;
  /** 実支払の合計（同上） */
  paidTotal: number;
  /** 節約額の累計。値上がりで買った場合は負として算入する */
  savedTotal: number;
  /** 平均割引率（0〜1）。作品ごとの率の単純平均ではなく **合計ベースの加重平均** */
  averageDiscountRate: number;
  /** 定価と実支払が揃って比較できた作品数 */
  contentCount: number;
}

export interface UnreadSummary {
  /** 未閲覧作品の取得価格合計 */
  amount: number;
  /** 未閲覧の作品数（root 単位・価格が確定しているもの） */
  count: number;
  /** メーターの分母。閲覧済みも含む蔵書全体（ゴミ箱を除く） */
  totalAmount: number;
  totalCount: number;
}

export interface CostPerHourEntry {
  /** root content id */
  contentId: number;
  title: string;
  amount: number;
  viewedMs: number;
  yenPerHour: number;
}

export interface SpendingShare {
  id: number;
  name: string;
  amount: number;
  /** 支出のあった作品数（root 単位） */
  count: number;
}

export interface AggregateMoneyResult {
  /**
   * **購入（PriceRecord）だけ**の総額（全体値。ゴミ箱・非表示も含む）。
   * サブスクを足した総額が要るときは {@link AggregateMoneyResult.grandTotal} を使う
   * （既存タイル「購入額」の意味を保つため、ここへサブスクを混ぜない）。
   */
  paidTotal: number;
  /** サブスク契約の課金の総額（期間内） */
  subscriptionTotal: number;
  /** `paidTotal + subscriptionTotal` */
  grandTotal: number;
  /** 支出の推移。観測された最初と最後の月の間は支出 0 の月も埋める */
  monthly: MonthlySpendingPoint[];
  /** 年次ロールアップ。月次の畳み込みで厳密に求まるので同一結果に同梱する */
  yearly: YearlySpendingPoint[];
  /**
   * サブスクの指標。契約が無ければ null。
   * **`running` / `dormant` は期間フィルタに依らず全期間・`now` 基準で計算する**
   * （「今後いくら出ていくか」「解約し忘れ」は現在の状態を示す指標なので、期間で切ると
   * 意味が壊れる）。UI ではこの非対称を注記で伝えること。
   */
  subscription: AggregateSubscriptionResult | null;
  savings: SavingsSummary;
  unread: UnreadSummary;
  /** 円/時間の昇順（コスパが良い順）。末尾を取れば「高くついた作品」になる */
  costPerHour: CostPerHourEntry[];
  /** 支出の降順。0 円の出版社も欠落させない */
  publisherShare: SpendingShare[];
  /** 支出の降順。**複数作家の作品は各作家に満額を計上する**ため合計は `paidTotal` と一致しない */
  creatorShare: SpendingShare[];
}

/** root ごとの金額の畳み込み結果 */
interface RootMoney {
  rootId: number;
  /** paid の合計（バリアント分を含む） */
  paidTotal: number;
  /** 金額が確定した paid レコードの件数 */
  paidCount: number;
  /** 取得日が最新の paid / list。節約額はこの1件ずつで比較する（記録し直しの二重計上を防ぐ） */
  latestPaid: number | null;
  latestPaidAt: number;
  latestList: number | null;
  latestListAt: number;
}

function emptyRoot(rootId: number): RootMoney {
  return {
    rootId,
    paidTotal: 0,
    paidCount: 0,
    latestPaid: null,
    latestPaidAt: Number.NEGATIVE_INFINITY,
    latestList: null,
    latestListAt: Number.NEGATIVE_INFINITY
  };
}

export function aggregateMoney(input: AggregateMoneyInput): AggregateMoneyResult {
  const { priceRows, contents, visibleIds, viewedRootIds, viewedMsByRootId, dayOptions } = input;

  const byId = new Map<number, MoneyContentRow>();
  for (const c of contents) byId.set(c.id, c);

  const roots = new Map<number, RootMoney>();
  const monthAcc = new Map<string, SpendingBreakdown>();
  let paidTotal = 0;

  for (const row of priceRows) {
    if (row.priceType !== 'paid' && row.priceType !== 'list') continue;
    const amount = resolveRecordAmount(row);
    if (amount === null) continue;

    const rootId = rootIdOf(byId, row.contentId);
    const acc = roots.get(rootId) ?? emptyRoot(rootId);
    const at = row.acquiredAt.getTime();

    if (row.priceType === 'paid') {
      paidTotal += amount;
      acc.paidTotal += amount;
      acc.paidCount++;
      if (at >= acc.latestPaidAt) {
        acc.latestPaid = amount;
        acc.latestPaidAt = at;
      }
      addSpending(monthAcc, toStatMonth(at, dayOptions), 'purchase', amount);
    } else if (at >= acc.latestListAt) {
      acc.latestList = amount;
      acc.latestListAt = at;
    }
    roots.set(rootId, acc);
  }

  // サブスクは契約単位の支出で、作品には紐づかない。だから月次と総額にだけ合流させ、
  // 積読・節約額・コスパ・シェア（どれも作品が単位）には一切混ぜない
  const subscription =
    input.subscription === null
      ? null
      : aggregateSubscription({
          ...input.subscription,
          contents,
          viewedMsByRootId,
          dayOptions
        });

  if (subscription !== null) {
    for (const event of subscription.events) {
      addSpending(monthAcc, event.month, 'subscription', event.amount);
    }
  }

  const subscriptionTotal = subscription?.total ?? 0;
  const monthly = buildMonthlySpending(monthAcc);

  return {
    paidTotal,
    subscriptionTotal,
    grandTotal: paidTotal + subscriptionTotal,
    monthly,
    yearly: buildYearly(monthly),
    subscription,
    savings: buildSavings(roots),
    unread: buildUnread(roots, byId, viewedRootIds),
    costPerHour: buildCostPerHour(roots, byId, visibleIds, viewedMsByRootId),
    ...buildShares(roots, byId, input.publishers, input.creators)
  };
}

/**
 * 価格の付いた行を本体（root）へ寄せる。`PriceRecord` は本来親にしか付かないが、
 * バリアントに付いた場合も本体へ畳まないとランキングが 0 円の子で埋まる。
 */
function rootIdOf(byId: Map<number, MoneyContentRow>, contentId: number): number {
  const c = byId.get(contentId);
  if (!c) return contentId;
  return c.parentContentId !== null && byId.has(c.parentContentId) ? c.parentContentId : c.id;
}

function buildSavings(roots: Map<number, RootMoney>): SavingsSummary {
  let listTotal = 0;
  let paidTotal = 0;
  let contentCount = 0;
  for (const r of roots.values()) {
    // 定価が無い作品は割引率の分母を持たないので比較対象にしない
    if (r.latestPaid === null || r.latestList === null) continue;
    listTotal += r.latestList;
    paidTotal += r.latestPaid;
    contentCount++;
  }
  const savedTotal = listTotal - paidTotal;
  return {
    listTotal,
    paidTotal,
    savedTotal,
    averageDiscountRate: listTotal > 0 ? savedTotal / listTotal : 0,
    contentCount
  };
}

function buildUnread(
  roots: Map<number, RootMoney>,
  byId: Map<number, MoneyContentRow>,
  viewedRootIds: Set<number>
): UnreadSummary {
  const sum: UnreadSummary = { amount: 0, count: 0, totalAmount: 0, totalCount: 0 };
  for (const r of roots.values()) {
    if (r.paidCount === 0) continue;
    const c = byId.get(r.rootId);
    // ゴミ箱の作品は「これから読む蔵書」ではないので積読に数えない（損切り額は health 側の指標）
    if (!c || c.deletedAt) continue;
    sum.totalAmount += r.paidTotal;
    sum.totalCount++;
    if (viewedRootIds.has(r.rootId)) continue;
    sum.amount += r.paidTotal;
    sum.count++;
  }
  return sum;
}

function buildCostPerHour(
  roots: Map<number, RootMoney>,
  byId: Map<number, MoneyContentRow>,
  visibleIds: Set<number> | null,
  viewedMsByRootId: Map<number, number>
): CostPerHourEntry[] {
  const out: CostPerHourEntry[] = [];
  for (const r of roots.values()) {
    if (r.paidCount === 0) continue;
    const c = byId.get(r.rootId);
    if (!c || c.deletedAt) continue;
    if (visibleIds !== null && !visibleIds.has(r.rootId)) continue;
    const viewedMs = viewedMsByRootId.get(r.rootId) ?? 0;
    // 未閲覧・0ms は 0 除算で Infinity になりランキング上位を占拠する
    if (viewedMs <= 0) continue;
    out.push({
      contentId: r.rootId,
      title: c.title,
      amount: r.paidTotal,
      viewedMs,
      yenPerHour: r.paidTotal / (viewedMs / HOUR_MS)
    });
  }
  return out.sort((a, b) => a.yenPerHour - b.yenPerHour || a.contentId - b.contentId);
}

function bump(
  acc: Map<number, { amount: number; count: number }>,
  id: number,
  amount: number
): void {
  const cur = acc.get(id) ?? { amount: 0, count: 0 };
  cur.amount += amount;
  cur.count++;
  acc.set(id, cur);
}

function toShares(
  masters: MoneyMaster[],
  acc: Map<number, { amount: number; count: number }>
): SpendingShare[] {
  return masters
    .map((m) => ({ id: m.id, name: m.name, ...(acc.get(m.id) ?? { amount: 0, count: 0 }) }))
    .sort((a, b) => b.amount - a.amount || a.id - b.id);
}

function buildShares(
  roots: Map<number, RootMoney>,
  byId: Map<number, MoneyContentRow>,
  publishers: MoneyMaster[],
  creators: MoneyMaster[]
): { publisherShare: SpendingShare[]; creatorShare: SpendingShare[] } {
  const pubAcc = new Map<number, { amount: number; count: number }>();
  const creAcc = new Map<number, { amount: number; count: number }>();
  for (const r of roots.values()) {
    if (r.paidCount === 0) continue;
    // シェアは「実際に払った金額」の内訳なのでゴミ箱の作品も含める（タイトルは出さない）
    const c = byId.get(r.rootId);
    if (!c) continue;
    if (c.publisherId !== null) bump(pubAcc, c.publisherId, r.paidTotal);
    for (const creatorId of c.creatorIds) bump(creAcc, creatorId, r.paidTotal);
  }
  return {
    publisherShare: toShares(publishers, pubAcc),
    creatorShare: toShares(creators, creAcc)
  };
}

/**
 * 金銭系の集計に要る行をまとめて読み、キャッシュに載せる。
 *
 * 集計そのものは `aggregateMoney.ts`（DB に触らない純粋関数）。ここでの責務は 3 つ:
 *   ① `Decimal` を **読んだ直後に** number へ正規化する（`toAmount`）。`0 + decimal` は
 *      例外を投げずに文字列連結へ化けるため、集計層より奥に Decimal を入れない
 *   ② 作家 id を `resolveContentCreatorIds` で束ねる（assignment / サブスク / SNS の 3 経路。
 *      1 つでも欠かすと作家別シェアから作品が消え、単純加算すると二重に数える）
 *   ③ 閲覧実績（積読判定・コスパ）を **全期間** で取る。`from`/`to` は支出（PriceRecord）に
 *      だけ効かせる — 期間内に読んでいないだけの作品を「積読」と呼ぶと数字が嘘になる
 *   ④ サブスク契約を **where 無しで全件** 取る。継続中の固定費も放置検知も期間に依らない
 *      指標なので、ここで期間に絞ると「先月だけ表示」にした瞬間に固定費が消える
 *
 * ## これ以上関心事を足すなら分割する
 * `scanMoney` の `Promise.all` は既に 9 本あり、本ファイルは行数規約の目安を超えている。
 * 次に読むものが増えるときは、ここへ足さずに**読む責務を分ける**こと
 * （例: サブスク側の 4 本を `loadSubscriptionRows()` へ切り出して合成する）。
 */
import type { PrismaClient } from '../prismaClient';
import { resolveContentCreatorIds } from '../contentCreators';
import { isContentVisible, isUnrestricted, type AccessScope } from '../contentScope';
import type { StatDayOptions } from './dayBoundary';
import {
  aggregateMoney,
  resolveRecordAmount,
  toAmount,
  type AggregateMoneyResult,
  type MoneyContentRow,
  type MoneyMaster,
  type MoneyPriceRow
} from './aggregateMoney';
import { buildStatsCacheKey, getCachedStat } from './statsCache';
import type { StatsSnapshotRequest } from './loadSessionStats';
import type { SubscriptionContractRow } from './aggregateSubscription';
import type { SubscriptionMaster } from './subscriptionTargets';
import type { BillingCycle } from './subscriptionBilling';

/** 視聴制限の判定に要るぶんだけ `MoneyContentRow` を広げたもの */
export type MoneySnapshotRow = MoneyContentRow & { maturityRatingId: string | null };

export interface MoneySnapshot {
  /** 期間で絞った PriceRecord（金額は number へ正規化済み） */
  priceRows: MoneyPriceRow[];
  contents: MoneySnapshotRow[];
  contentById: Map<number, MoneySnapshotRow>;
  publishers: MoneyMaster[];
  creators: MoneyMaster[];
  /** 一度でも閲覧された root content id（全期間） */
  viewedRootIds: Set<number>;
  /** root content id → 閲覧時間（全期間） */
  viewedMsByRootId: Map<number, number>;
  /** root content id → 最終閲覧日時（全期間）。放置検知に使う */
  lastViewedAtByRootId: Map<number, Date>;
  /** content id → 最終取得日時。同上 */
  lastAcquiredAtByContentId: Map<number, Date>;
  /** サブスク契約**全件**（期間で絞らない） */
  contracts: SubscriptionContractRow[];
  /** プランマスタ。名前は「作家名 / プラン名」に整形済み */
  plans: SubscriptionMaster[];
  platforms: SubscriptionMaster[];
}

export function loadMoneySnapshot(
  db: PrismaClient,
  req: StatsSnapshotRequest
): Promise<MoneySnapshot> {
  // 粒度には依存しないのでキーへ入れない（月別グラフと年別グラフで読み直さない）
  const key = buildStatsCacheKey('money', [
    req.userId,
    req.from.toISOString(),
    req.to.toISOString()
  ]);
  return getCachedStat(key, () => scanMoney(db, req), { force: req.force });
}

async function scanMoney(db: PrismaClient, req: StatsSnapshotRequest): Promise<MoneySnapshot> {
  const [
    rawPrices,
    rawContents,
    publishers,
    creators,
    viewed,
    contracts,
    plans,
    platforms,
    acquired
  ] = await Promise.all([
    db.priceRecord.findMany({
      where: { acquiredAt: { gte: req.from, lte: req.to } },
      select: {
        contentId: true,
        priceType: true,
        price: true,
        currency: true,
        baseAmount: true,
        baseCurrency: true,
        acquiredAt: true
      }
    }),
    db.content.findMany({
      select: {
        id: true,
        title: true,
        parentContentId: true,
        deletedAt: true,
        maturityRatingId: true,
        platformId: true,
        contentPurchase: { select: { publisherId: true, authorId: true } },
        contentSubscription: { select: { authorId: true, planId: true } },
        contentSocialMedia: { select: { authorId: true } },
        contentCreatorAssignments: { select: { creatorId: true } }
      }
    }),
    db.publisher.findMany({ select: { id: true, name: true } }),
    db.creator.findMany({ select: { id: true, name: true } }),
    // 積読・コスパは全期間の閲覧で判定する。返る行は作品数で頭打ち。
    // 最終閲覧日は放置検知に使う（同じ groupBy に相乗りするのでクエリは増えない）
    db.viewSession.groupBy({
      by: ['rootContentId'],
      where: req.userId === null ? {} : { userId: req.userId },
      _sum: { activeMs: true },
      _max: { startedAt: true }
    }),
    // **where 無しで全件**。継続中の固定費も放置検知も期間に依らない指標なので、
    // 期間で絞ると「先月だけ表示」にした瞬間に固定費が消える
    db.subscriptionContract.findMany(),
    db.subscriptionPlan.findMany({ select: { id: true, name: true, authorId: true } }),
    db.platform.findMany({ select: { id: true, name: true } }),
    // 作品ごとの最終取得日。閲覧が無くても取得が続いていれば放置ではない
    db.priceRecord.groupBy({ by: ['contentId'], _max: { acquiredAt: true } })
  ]);

  const priceRows: MoneyPriceRow[] = rawPrices.map((row) => ({
    contentId: row.contentId,
    priceType: row.priceType,
    price: toAmount(row.price),
    currency: row.currency,
    baseAmount: toAmount(row.baseAmount),
    baseCurrency: row.baseCurrency,
    acquiredAt: row.acquiredAt
  }));

  const contents: MoneySnapshotRow[] = rawContents.map((row) => ({
    id: row.id,
    title: row.title,
    parentContentId: row.parentContentId,
    deletedAt: row.deletedAt,
    maturityRatingId: row.maturityRatingId,
    publisherId: row.contentPurchase?.publisherId ?? null,
    platformId: row.platformId,
    subscriptionPlanId: row.contentSubscription?.planId ?? null,
    hasSubscription: row.contentSubscription !== null,
    creatorIds: [
      ...resolveContentCreatorIds({
        creatorAssignments: row.contentCreatorAssignments,
        subscriptionAuthorId: row.contentSubscription?.authorId ?? null,
        socialMediaAuthorId: row.contentSocialMedia?.authorId ?? null,
        purchaseAuthorId: row.contentPurchase?.authorId ?? null
      })
    ]
  }));

  const viewedRootIds = new Set<number>();
  const viewedMsByRootId = new Map<number, number>();
  const lastViewedAtByRootId = new Map<number, Date>();
  for (const row of viewed) {
    if (row.rootContentId === null) continue;
    viewedRootIds.add(row.rootContentId);
    viewedMsByRootId.set(row.rootContentId, row._sum.activeMs ?? 0);
    if (row._max.startedAt !== null)
      lastViewedAtByRootId.set(row.rootContentId, row._max.startedAt);
  }

  const lastAcquiredAtByContentId = new Map<number, Date>();
  for (const row of acquired) {
    if (row._max.acquiredAt !== null)
      lastAcquiredAtByContentId.set(row.contentId, row._max.acquiredAt);
  }

  const creatorNames = new Map(creators.map((c) => [c.id, c.name]));

  return {
    priceRows,
    contents,
    contentById: new Map(contents.map((c) => [c.id, c])),
    publishers,
    creators,
    viewedRootIds,
    viewedMsByRootId,
    lastViewedAtByRootId,
    lastAcquiredAtByContentId,
    contracts: contracts.map((row) => ({
      id: row.id,
      planId: row.planId,
      platformId: row.platformId,
      // 契約日は UTC 00:00 固定で保存されたカレンダー日。日付メソッドを通さず文字列で切る
      startedAt: row.startedAt.toISOString().slice(0, 10),
      endedAt: row.endedAt === null ? null : row.endedAt.toISOString().slice(0, 10),
      cycle: row.cycle as BillingCycle,
      amount: toAmount(row.amount),
      currency: row.currency,
      baseAmount: toAmount(row.baseAmount),
      baseCurrency: row.baseCurrency
    })),
    // プラン名だけだと「月額プラン」のように作家をまたいで重複するので作家名を冠する
    plans: plans.map((p) => ({
      id: p.id,
      name: `${creatorNames.get(p.authorId) ?? '不明な作者'} / ${p.name}`
    })),
    platforms
  };
}

/**
 * スナップショットへ視聴制限を当てて集計する。**リクエストごとに呼ぶ**（結果は共有しない）。
 * 金銭系は admin 限定なので実際には常に制限なしだが、可視性の適用箇所を
 * 蔵書側（`aggregateLibrarySnapshot`）と同じ形に揃えておく。
 *
 * `subscriptionOptions` を省略すると**サブスクを集計しない**（購入だけの結果になる）。
 * 作品別ランキングのようにサブスクと無関係な用途で、契約の展開コストを払わないための口。
 */
export function aggregateMoneySnapshot(
  snapshot: MoneySnapshot,
  scope: AccessScope,
  dayOptions: StatDayOptions,
  subscriptionOptions?: SubscriptionAggregateOptions
): AggregateMoneyResult {
  return aggregateMoney({
    priceRows: snapshot.priceRows,
    contents: snapshot.contents,
    visibleIds: visibleMoneyIds(snapshot, scope),
    viewedRootIds: snapshot.viewedRootIds,
    viewedMsByRootId: snapshot.viewedMsByRootId,
    publishers: snapshot.publishers,
    creators: snapshot.creators,
    dayOptions,
    subscription:
      subscriptionOptions === undefined
        ? null
        : {
            contracts: snapshot.contracts,
            plans: snapshot.plans,
            platforms: snapshot.platforms,
            lastViewedAtByRootId: snapshot.lastViewedAtByRootId,
            lastAcquiredAtByContentId: snapshot.lastAcquiredAtByContentId,
            idleDays: subscriptionOptions.idleDays,
            from: subscriptionOptions.from,
            to: subscriptionOptions.to,
            now: subscriptionOptions.now
          }
  });
}

/**
 * サブスク集計に要るリクエスト側の値。
 *
 * **`now` はキャッシュの外から渡す**のが要点。スナップショット（60秒キャッシュ）に
 * 焼き付けると、キャッシュが温かい間ずっと古い「今日」で課金イベントが打ち切られる。
 */
export interface SubscriptionAggregateOptions {
  from: Date;
  to: Date;
  now: Date;
  idleDays: number;
}

function visibleMoneyIds(snapshot: MoneySnapshot, scope: AccessScope): Set<number> | null {
  if (isUnrestricted(scope)) return null;
  const ids = new Set<number>();
  for (const row of snapshot.contents) {
    if (isContentVisible(scope, row.maturityRatingId)) ids.add(row.id);
  }
  return ids;
}

/**
 * 実支払を作品（root）単位で畳む。価格ランキング用。
 *
 * `aggregateMoney` は総額・シェア・コスパしか返さないが、ランキングには作品ごとの
 * 取得価格が要る。**同じ規則で畳むこと**（`priceType='paid'` のみ / 換算できない行は捨てる /
 * バリアントに付いた価格は本体へ寄せる）。ここがずれると支出の合計とランキングが食い違う。
 */
export function paidTotalsByRoot(snapshot: MoneySnapshot): Map<number, number> {
  const totals = new Map<number, number>();
  for (const row of snapshot.priceRows) {
    if (row.priceType !== 'paid') continue;
    const amount = resolveRecordAmount(row);
    if (amount === null) continue;
    const rootId = rootIdOf(snapshot, row.contentId);
    totals.set(rootId, (totals.get(rootId) ?? 0) + amount);
  }
  return totals;
}

function rootIdOf(snapshot: MoneySnapshot, contentId: number): number {
  const content = snapshot.contentById.get(contentId);
  if (!content) return contentId;
  return content.parentContentId !== null && snapshot.contentById.has(content.parentContentId)
    ? content.parentContentId
    : content.id;
}

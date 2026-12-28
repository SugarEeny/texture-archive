import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { createRequireAdmin } from '../../helpers/auth';
import { aggregateMoneySnapshot, loadMoneySnapshot } from '../../helpers/stats/loadMoneyStats';
import { loadStatsSettings, parseLimit, parseStatsQuery, toDayOptions } from './params';

/**
 * 支出・節約額・積読・コスパ・シェア。**admin 限定**。
 *
 * 金額は「誰がいくら使ったか」そのもので、他の統計（時間・容量）と違い数字だけで
 * 十分に機微な情報になる。`createWriteGuard` は GET を素通しするので、ここで自分で塞ぐ。
 *
 * **パスを '/stats/money' に限定するのが要点**。`router.use(createRequireAdmin())` と書くと、
 * 本ルータを素通りする他の `/api` リクエストまで 403 になる（users.ts / export.ts と同じ理由）。
 * 価格を露出する `/stats/rankings?metric=price|cost-per-hour` にも同じ判定を入れてあり、
 * そちらを迂回路にできないようにしている。
 *
 * `from` / `to` は **PriceRecord の取得日**とサブスクの課金日にだけ効く。積読・コスパの閲覧実績は
 * 全期間で見る（期間内に読んでいないだけの作品を「積読」と呼ぶと数字が嘘になる）。
 *
 * ## 期間フィルタが効く指標／効かない指標
 * `paidTotal` / `subscriptionTotal` / `grandTotal` / `monthly` / `yearly` /
 * `subscriptionCostPerHour.amount` は**要求された期間**の支出を見る。
 * 対して **`running`（継続中の固定費）と `dormantSubscriptions`（放置検知）は期間に依らず
 * 常に「今」を基準に全期間で計算する**。どちらも「今後いくら出ていくか」「解約し忘れていないか」
 * という現在の状態を示す指標で、「先月だけ表示」にした瞬間に固定費が消えるのは意味が通らない。
 * `dormantSubscriptions.totalPaid` も同じ理由で期間では切らない。
 * **この非対称は UI 側で注記として読者に伝えること**（数字だけ見ると期間指定が効いていない
 * ように見えるため）。
 */

/** コスパ・シェアの既定件数 */
const DEFAULT_LIMIT = 20;

/** 契約が 1 本も無いときの固定費。キーを欠落させるとフロントが分岐だらけになる */
const EMPTY_RUNNING = { monthlyAmount: 0, yearlyAmount: 0, activeCount: 0 };

export function createStatsMoneyRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.use('/stats/money', createRequireAdmin());

  router.get(
    '/stats/money',
    asyncHandler(async (req, res) => {
      const query = parseStatsQuery(req);
      const limit = parseLimit(req.query.limit, DEFAULT_LIMIT);
      // 設定は 1 回だけ読む。`readAppSettings` はキャッシュを持たないので、日境界と
      // 放置日数を別々に読むと 1 リクエストで readFile + zod safeParse が二重に走る
      const [snapshot, stats] = await Promise.all([
        loadMoneySnapshot(db, query),
        loadStatsSettings(dataDir)
      ]);
      const dayOptions = toDayOptions(stats);
      // now はキャッシュの外で採る。スナップショットへ焼き付けると、キャッシュが温かい間
      // ずっと古い「今日」で課金イベントが打ち切られる
      const result = aggregateMoneySnapshot(snapshot, query.accessScope, dayOptions, {
        from: query.from,
        to: query.to,
        now: new Date(),
        idleDays: stats.subscriptionIdleDays
      });

      res.json({
        scope: query.scope,
        from: query.from.toISOString(),
        to: query.to.toISOString(),
        paidTotal: result.paidTotal,
        subscriptionTotal: result.subscriptionTotal,
        grandTotal: result.grandTotal,
        monthly: result.monthly,
        yearly: result.yearly,
        running: result.subscription?.running ?? EMPTY_RUNNING,
        subscriptionCostPerHour: (result.subscription?.costPerHour ?? []).slice(0, limit),
        dormantSubscriptions: (result.subscription?.dormant ?? []).slice(0, limit),
        contractTimeline: result.subscription?.timeline ?? [],
        savings: result.savings,
        unread: result.unread,
        // 円/時間の昇順なので、先頭が「元を取った作品」・末尾が「高くついた作品」
        costPerHour: {
          best: result.costPerHour.slice(0, limit),
          worst: [...result.costPerHour].reverse().slice(0, limit)
        },
        publisherShare: result.publisherShare.slice(0, limit),
        creatorShare: result.creatorShare.slice(0, limit)
      });
    })
  );

  return router;
}

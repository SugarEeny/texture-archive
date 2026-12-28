import type { Prisma } from './prismaClient';

/** `$queryRaw` さえあれば良い（PrismaClient / トランザクションクライアントのどちらでも受ける） */
type QueryableDb = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * サブスクプランごとに、そのプランを使う作品（`ContentSubscription.planId` → `Content.platformId`）の
 * プラットフォーム ID を集める（重複なし・昇順）。
 *
 * `subscriptionPlans.ts` の GET 一覧の `usageCount`（`_count.subscriptions`、無条件）と
 * 母集団を揃えるため、Content の `deletedAt` / `parentContentId` によるフィルタは一切かけない。
 *
 * Prisma のリレーション select にしないのは、`subscriptions.map(s => s.content.platformId)` だと
 * プランに紐づく作品数ぶんの行を丸ごと転送してからアプリ側で去重・整列することになるため。
 * SQL 側で `DISTINCT` して (planId, platformId) の組だけに畳む。
 */
export async function loadSubscriptionPlanPlatformIds(
  db: QueryableDb
): Promise<Map<number, number[]>> {
  const rows = await db.$queryRaw<{ plan_id: unknown; platform_id: unknown }[]>`
    SELECT DISTINCT cs.plan_id AS plan_id, c.platform_id AS platform_id
    FROM content_subscriptions cs
    JOIN contents c ON c.id = cs.content_id
    WHERE cs.plan_id IS NOT NULL AND c.platform_id IS NOT NULL`;

  const result = new Map<number, number[]>();
  for (const row of rows) {
    // better-sqlite3 経由の整数は bigint に化ける経路がある（previewRemap.ts と同じ理由で明示的に落とす）
    const planId = Number(row.plan_id);
    const platformId = Number(row.platform_id);
    const list = result.get(planId);
    if (list) list.push(platformId);
    else result.set(planId, [platformId]);
  }
  for (const list of result.values()) list.sort((a, b) => a - b);
  return result;
}

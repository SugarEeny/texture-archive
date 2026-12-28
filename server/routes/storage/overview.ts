import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { requireScope } from '../../middleware/accessScope';
import { isUnrestricted, isContentVisible } from '../../helpers/contentScope';
import { getStorageUsage } from '../../helpers/storage/usage/cache';
import { aggregateUsage } from '../../helpers/storage/usage/aggregate';
import type { UsageBucketId } from '../../helpers/storage/usage/dataBuckets';

/**
 * ストレージ使用量の概要。表示は全員に開く（削除だけ admin 限定）。
 *
 * 視聴制限は作品別一覧にのみ適用する。用途別・種類別・ゴミ箱の合計は全体値のまま
 * 返す — 容量の数字だけでは作品タイトルが漏れないため。
 *
 * 作品別一覧は容量の上位だけを返し、溢れた分は件数と合計に畳む（aggregate.ts の
 * MAX_CONTENT_ROWS）。視聴制限を通したあとに切るので、溢れ件数からも作品は漏れない。
 */
export function createStorageOverviewRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/storage/overview',
    asyncHandler(async (req, res) => {
      const scope = requireScope(req);
      const scan = await getStorageUsage(dataDir, db, { force: req.query.force === '1' });

      // 走査結果に maturityRatingId を載せてあるので追加クエリは不要
      const visibleIds = isUnrestricted(scope)
        ? null
        : new Set(
            scan.rows
              .filter((row) => isContentVisible(scope, row.maturityRatingId))
              .map((row) => row.id)
          );

      const aggregated = aggregateUsage({
        rows: scan.rows,
        visibleIds,
        bytesByContentId: scan.bytesByContentId,
        contentTypes: scan.contentTypes
      });

      res.json({
        disk: scan.disk,
        data: { total: scan.dataTotal, buckets: toBucketList(scan.buckets) },
        contentTypes: aggregated.contentTypes,
        contents: aggregated.contents,
        trash: aggregated.trash,
        orphans: {
          items: scan.orphans,
          bytes: scan.orphanBytes,
          truncated: scan.orphanTruncated
        },
        scannedAt: scan.scannedAt,
        durationMs: scan.durationMs
      });
    })
  );

  return router;
}

/** UI がそのまま並べられるよう、容量の降順の配列で返す */
function toBucketList(buckets: Record<UsageBucketId, number>): { id: string; bytes: number }[] {
  return Object.entries(buckets)
    .map(([id, bytes]) => ({ id, bytes }))
    .sort((a, b) => b.bytes - a.bytes);
}

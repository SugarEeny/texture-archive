import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import type { AccessScope } from '../../helpers/contentScope';
import { isContentVisible } from '../../helpers/contentScope';
import {
  aggregateLibrarySnapshot,
  loadLibrarySnapshot,
  type LibrarySnapshot
} from '../../helpers/stats/loadLibraryStats';
import { loadStatsOptions, parseStatsQuery } from './params';

/**
 * 蔵書の健全性。メタデータ欠落・シリーズの巻抜け・バリアントの重複容量・ゴミ箱。
 *
 * 可視性の切り分け:
 *   - 欠落件数・ゴミ箱の合計は**全体値**（数字だけではタイトルが漏れない）
 *   - 巻抜けは `aggregateLibrary` 側で視聴制限が掛かる（**所持判定は全作品から / 範囲は
 *     見える作品から**取るので、見えない巻を「持っていない」と嘘をつかない）
 *   - **ゴミ箱の作品別明細は admin 限定**。削除済み作品は一覧・検索から消えており、
 *     ここが唯一タイトルを露出させる経路になるため
 */

/** ゴミ箱明細の上限。数千件をそのまま返しても画面で使えない */
const TRASH_DETAIL_LIMIT = 100;

export function createStatsHealthRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/stats/health',
    asyncHandler(async (req, res) => {
      const query = parseStatsQuery(req);
      const [snapshot, { dayOptions }] = await Promise.all([
        loadLibrarySnapshot(db, query),
        loadStatsOptions(dataDir)
      ]);
      const result = aggregateLibrarySnapshot(snapshot, query.accessScope, dayOptions);

      res.json({
        scope: query.scope,
        health: result.health,
        seriesGaps: result.seriesGaps,
        variantBytes: result.variantBytes,
        trash: buildTrash(snapshot, query.accessScope)
      });
    })
  );

  return router;
}

interface TrashSummary {
  count: number;
  bytes: number;
  /** admin のみ。削除済み作品のタイトルを含む */
  contents?: { id: number; title: string; bytes: number; deletedAt: string }[];
}

function buildTrash(snapshot: LibrarySnapshot, scope: AccessScope): TrashSummary {
  const summary: TrashSummary = { count: 0, bytes: 0 };
  const detail: { id: number; title: string; bytes: number; deletedAt: string }[] = [];

  for (const row of snapshot.rows) {
    if (row.deletedAt === null) continue;
    const bytes = snapshot.fileStats.get(row.id)?.bytes ?? 0;
    summary.count++;
    summary.bytes += bytes;
    // 明細は admin 限定だが、視聴制限も併せて効かせる（admin は常に無制限なので実質は保険）
    if (!scope.isAdmin || !isContentVisible(scope, row.maturityRatingId)) continue;
    detail.push({
      id: row.id,
      title: row.title,
      bytes,
      deletedAt: row.deletedAt.toISOString()
    });
  }

  if (!scope.isAdmin) return summary;
  summary.contents = detail
    .sort((a, b) => b.bytes - a.bytes || a.id - b.id)
    .slice(0, TRASH_DETAIL_LIMIT);
  return summary;
}

import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { isContentVisible, type AccessScope } from '../../helpers/contentScope';
import { buildSessionRanking, foldSessionsByGroup } from '../../helpers/stats/aggregateSessions';
import { loadSessionSnapshot } from '../../helpers/stats/loadSessionStats';
import {
  aggregateLibrarySnapshot,
  loadLibrarySnapshot,
  type LibrarySnapshot
} from '../../helpers/stats/loadLibraryStats';
import { isTagVisible } from '../../helpers/tagScope';
import { loadStatsOptions, parseLimit, parseStatsQuery, toSessionAxis } from './params';

/**
 * タグの利用状況。付いている作品数と、そのタグの作品をどれだけ見たか。
 *
 * タグ名は作品名ではないが、**利用数は見える作品だけで数える**
 * （制限作品にしか付いていないタグが「1 件で使われている」と出ると、
 * 閲覧時間 0 の行と突き合わせて存在が透ける）。利用数 0 になったタグは一覧から落とす。
 *
 * 「タグ付け欠落」は蔵書全体の健全性指標なので `/stats/health` と同じ全体値を返す
 * （数字だけで作品は特定できない）。
 */

const DEFAULT_LIMIT = 50;

export function createStatsTagsRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/stats/tags',
    asyncHandler(async (req, res) => {
      const query = parseStatsQuery(req);
      const limit = parseLimit(req.query.limit, DEFAULT_LIMIT);
      const options = await loadStatsOptions(dataDir);
      const [library, sessions] = await Promise.all([
        loadLibrarySnapshot(db, query),
        loadSessionSnapshot(
          db,
          { ...query, granularity: toSessionAxis(query.granularity) },
          options
        )
      ]);

      const tagIdsByContentId = buildTagIndex(library, query.accessScope);
      const ranking = buildSessionRanking(sessions.contentStats, {
        contents: sessions.contents,
        scope: query.accessScope
      });
      const usageByTag = foldSessionsByGroup(ranking.contents, tagIdsByContentId);

      const counts = new Map<number, number>();
      for (const tagIds of tagIdsByContentId.values()) {
        for (const tagId of tagIds) counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
      }

      // 見えない（R18 の）タグの行はここで落とす。library はキャッシュ共有なので scope 依存の絞りは持ち込まない
      const tags = library.tags
        .filter((tag) => isTagVisible(query.accessScope, tag.adult))
        .map((tag) => ({
          id: tag.id,
          title: tag.title,
          contents: counts.get(tag.id) ?? 0,
          activeMs: usageByTag.get(tag.id)?.activeMs ?? 0,
          sessions: usageByTag.get(tag.id)?.countedSessions ?? 0
        }))
        .filter((row) => row.contents > 0)
        .sort((a, b) => b.contents - a.contents || b.activeMs - a.activeMs || a.id - b.id);

      const { health } = aggregateLibrarySnapshot(library, query.accessScope, options.dayOptions);

      res.json({
        scope: query.scope,
        from: query.from.toISOString(),
        to: query.to.toISOString(),
        tags: tags.slice(0, limit),
        totalTags: tags.length,
        untagged: { contents: health.untagged }
      });
    })
  );

  return router;
}

/**
 * 作品（root）→ タグ id。**バリアントに付いたタグは本体へ寄せる**
 * （作品数の数え方を蔵書側と揃えるため）。ゴミ箱・制限作品は除く。
 */
function buildTagIndex(library: LibrarySnapshot, scope: AccessScope): Map<number, number[]> {
  const rowById = new Map(library.rows.map((row) => [row.id, row]));
  const index = new Map<number, number[]>();
  const seen = new Set<string>();

  for (const assignment of library.tagAssignments) {
    const row = rowById.get(assignment.contentId);
    if (!row || row.deletedAt !== null) continue;
    if (!isContentVisible(scope, row.maturityRatingId)) continue;
    const rootId = row.parentContentId ?? row.id;
    const key = `${rootId}:${assignment.tagId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = index.get(rootId);
    if (list) list.push(assignment.tagId);
    else index.set(rootId, [assignment.tagId]);
  }
  return index;
}

import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { parseIds } from '../../helpers/filterBuilder';
import { isTagVisible } from '../../helpers/tagScope';
import type { AccessScope } from '../../helpers/contentScope';
import { requireScope } from '../../middleware/accessScope';
import type {
  FilterRedirectsResponse,
  PlatformFilterRedirect,
  TagFilterRedirect
} from './filterRedirectsTypes';

export type { FilterRedirectsResponse, TagFilterRedirect, PlatformFilterRedirect };

async function loadTagRedirects(
  db: PrismaClient,
  ids: number[],
  scope: AccessScope
): Promise<TagFilterRedirect[]> {
  if (!ids.length) return [];
  const rows = await db.tagRedirect.findMany({
    where: { fromTagId: { in: ids } },
    select: {
      fromTagId: true,
      fromTitle: true,
      toTag: { select: { id: true, title: true, adult: true } }
    }
  });
  const byFrom = new Map<number, TagFilterRedirect>();
  for (const { toTag: t, ...r } of rows) {
    // 見えないタグへの統合先は出さない。to が空になった項目は byFrom に入れず丸ごと除く
    if (!isTagVisible(scope, t.adult)) continue;
    const toTag = { id: t.id, title: t.title };
    const hit = byFrom.get(r.fromTagId);
    if (hit) hit.to.push(toTag);
    else byFrom.set(r.fromTagId, { fromId: r.fromTagId, fromTitle: r.fromTitle, to: [toTag] });
  }
  return ids
    .filter((id, i) => ids.indexOf(id) === i && byFrom.has(id))
    .map((id) => {
      const entry = byFrom.get(id)!;
      entry.to.sort((a, b) => a.title.localeCompare(b.title, 'ja'));
      return entry;
    });
}

async function loadPlatformRedirects(
  db: PrismaClient,
  ids: number[]
): Promise<PlatformFilterRedirect[]> {
  if (!ids.length) return [];
  const rows = await db.platformRedirect.findMany({
    where: { fromPlatformId: { in: ids } },
    orderBy: { fromPlatformId: 'asc' },
    select: {
      fromPlatformId: true,
      fromName: true,
      toPlatform: { select: { id: true, name: true } }
    }
  });
  return rows.map((r) => ({ fromId: r.fromPlatformId, fromName: r.fromName, to: r.toPlatform }));
}

/**
 * 絞り込みに残った「消えた id」の統合先。画面のチップが「統合済み: 旧名 → 新名」と出すための読み取り口。
 * 記録の無い id は返さない。`/contents/:id` より前にマウントすること（:id='filter-redirects' に食われる）。
 */
export function createContentsFilterRedirectsRouter(db: PrismaClient) {
  const router = Router();
  router.get(
    '/contents/filter-redirects',
    asyncHandler(async (req, res) => {
      const scope = requireScope(req);
      const [tags, platforms] = await Promise.all([
        loadTagRedirects(db, parseIds(req.query.tag), scope),
        loadPlatformRedirects(db, parseIds(req.query.pid))
      ]);
      const body: FilterRedirectsResponse = { tags, platforms };
      res.json(body);
    })
  );
  return router;
}

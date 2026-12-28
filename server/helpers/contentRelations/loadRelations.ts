import type { PrismaClient } from '../prismaClient';
import { withMaturity, type AccessScope } from '../contentScope';
import { loadItemProgress } from '../loadItemProgress';
import { getUploadPhase } from '../uploadTasks/busyContents';
import { extractHostname } from '../urlDomain';
import { viewRelationFrom } from './relationPair';
import { relationRoleOrder, toRelationRole } from './roles';
import type { ContentRelationDto, RelationWork } from './types';

/**
 * 相手の作品をまとめて引く。ゴミ箱・視聴制限で見えない作品は Map に入らない
 * （呼び出し側は「無い」ものとして扱い、隠した事実を返さない）。
 * 相手が何件でもクエリ数は増えない（処理中の段階はキャッシュ済みの集合を引くだけ）。
 */
export async function loadRelationWorks(
  db: PrismaClient,
  ids: number[],
  scope: AccessScope,
  userId: string
): Promise<Map<number, RelationWork>> {
  if (ids.length === 0) return new Map();
  const rows = await db.content.findMany({
    where: withMaturity({ id: { in: ids }, deletedAt: null }, scope),
    select: {
      id: true,
      title: true,
      thumbnailPath: true,
      contentTypeId: true,
      volNumber: true,
      platform: { select: { name: true } }
    }
  });
  const progress = await loadItemProgress(
    db,
    rows.map((r) => r.id),
    userId
  );
  const works = await Promise.all(
    rows.map(async (row): Promise<RelationWork> => ({
      id: row.id,
      title: row.title,
      thumbnailUrl: row.thumbnailPath ? `/api/media/${row.id}/thumbnail` : null,
      contentTypeId: row.contentTypeId,
      platformName: row.platform?.name ?? null,
      volNumber: row.volNumber,
      progressPercent: progress.get(row.id)?.progressPercent ?? 0,
      isCompleted: progress.get(row.id)?.isCompleted ?? false,
      uploadState: await getUploadPhase(db, row.id)
    }))
  );
  return new Map(works.map((w) => [w.id, w]));
}

/** 本体 selfId の関連付けを、役割の順 → 登録順で返す */
export async function loadRelations(
  db: PrismaClient,
  selfId: number,
  scope: AccessScope,
  userId: string
): Promise<ContentRelationDto[]> {
  const rows = await db.contentRelation.findMany({
    where: { OR: [{ contentId: selfId }, { partnerContentId: selfId }] },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
  });
  const views = rows.map((row) => ({
    row,
    ...viewRelationFrom({ ...row, role: toRelationRole(row.role) }, selfId)
  }));
  const works = await loadRelationWorks(
    db,
    views.flatMap((v) => (v.partnerId === null ? [] : [v.partnerId])),
    scope,
    userId
  );

  const relations = views.flatMap(({ row, partnerId, role }): ContentRelationDto[] => {
    const base = { id: row.id, role, note: row.note };
    if (partnerId !== null) {
      const work = works.get(partnerId);
      return work ? [{ ...base, work, external: null }] : [];
    }
    const url = row.externalUrl ?? '';
    const external = { title: row.externalTitle ?? '', url, host: extractHostname(url) ?? url };
    return [{ ...base, work: null, external }];
  });
  // sort は安定なので、同じ役割の中は引いた順（登録順）のまま
  return relations.sort((a, b) => relationRoleOrder(a.role) - relationRoleOrder(b.role));
}

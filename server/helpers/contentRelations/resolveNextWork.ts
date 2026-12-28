import type { PrismaClient } from '../prismaClient';
import { withMaturity, type AccessScope } from '../contentScope';
import { SERIES_ORDER_BY } from '../resolveCompletionLists';
import { loadRelationWorks } from './loadRelations';
import type { ContentRelationDto, NextWorkDto } from './types';

/**
 * 「続きの作品」を決める。
 *
 * 手で付けた続き（所持して見える相手 → 未所持、同順位は登録順）を優先し、無ければ
 * 同じシリーズの次の巻。relations は見える相手に絞り込み済み・登録順であること。
 * 次の巻は件数上限のあるシリーズ棚からは導かず、DB で 1 件引く（11 巻目以降でも出す）。
 */
export async function resolveNextWork(
  db: PrismaClient,
  main: { id: number; seriesId: number | null; volNumber: number | null },
  relations: ContentRelationDto[],
  scope: AccessScope,
  userId: string
): Promise<NextWorkDto | null> {
  const sequels = relations.filter((r) => r.role === 'sequel');
  const manual = sequels.find((r) => r.work !== null) ?? sequels[0];
  if (manual) return { source: 'relation', relation: manual };

  if (main.seriesId === null || main.volNumber === null) return null;
  const next = await db.content.findFirst({
    where: withMaturity(
      {
        seriesId: main.seriesId,
        // gt は volNumber が null の作品を含めない
        volNumber: { gt: main.volNumber },
        deletedAt: null,
        parentContentId: null
      },
      scope
    ),
    orderBy: SERIES_ORDER_BY,
    select: { id: true }
  });
  if (!next) return null;
  const work = (await loadRelationWorks(db, [next.id], scope, userId)).get(next.id);
  return work ? { source: 'series', work } : null;
}

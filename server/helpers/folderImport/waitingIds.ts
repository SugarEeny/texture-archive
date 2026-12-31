import type { PrismaClient } from '../prismaClient';
import type { FolderImportWaitingId } from './importDtoTypes';
import { importSearchWhere } from './importItemQueries';

/** URL の形がそろっているかを見る採録の数 */
const URL_SAMPLE_SIZE = 50;

/**
 * 作品ページの URL の作り方を、同じプラットフォームの採録から読み取る。
 * プラットフォームは URL のひな形を持たないため。形がそろわなければ null
 * （違う作品のページを開かせるより、ID だけを出す方がよい）。
 */
export function inferWorkUrl(
  samples: readonly { externalId: string; url: string }[]
): ((externalId: string) => string) | null {
  const shapes = samples.map(({ externalId, url }) => url.split(externalId));
  const [first] = shapes;
  if (first === undefined || first.length !== 2) return null;
  const isSame = shapes.every(
    (shape) => shape.length === 2 && shape[0] === first[0] && shape[1] === first[1]
  );
  return isSame ? (id) => `${first[0]}${encodeURIComponent(id)}${first[1]}` : null;
}

/** 採録待ちの ID の一覧。拡張で採録しに行くときに使う */
export async function listWaitingIds(
  db: PrismaClient,
  scope: { q?: string; scanId?: number }
): Promise<FolderImportWaitingId[]> {
  const rows = await db.folderImportItem.findMany({
    where: {
      AND: [
        importSearchWhere(scope),
        { matchKind: 'waiting', state: { not: 'done' }, externalId: { not: null } }
      ]
    },
    select: { externalId: true, scan: { select: { platformId: true } } },
    orderBy: [{ sourcePath: 'asc' }, { unitKey: 'asc' }]
  });
  const platformIds = [...new Set(rows.map((row) => row.scan.platformId))];
  const urlOf = new Map(
    await Promise.all(
      platformIds.map(async (platformId) => {
        const samples =
          platformId === null
            ? []
            : await db.collectedMetadata.findMany({
                where: { platformId },
                select: { externalId: true, url: true },
                orderBy: { id: 'desc' },
                take: URL_SAMPLE_SIZE
              });
        return [platformId, inferWorkUrl(samples)] as const;
      })
    )
  );
  const unique = new Map<string, FolderImportWaitingId>();
  for (const { externalId, scan } of rows) {
    if (externalId === null) continue;
    const url = urlOf.get(scan.platformId)?.(externalId) ?? null;
    unique.set(`${scan.platformId}\0${externalId}`, { externalId, url });
  }
  return [...unique.values()];
}

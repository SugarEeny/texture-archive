import { nameWithoutAnnouncement } from './creatorNameBase';
import { lookupCreatorIds } from './entityResolver';
import type { Prisma, PrismaClient } from './prismaClient';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * 名前で Creator の id を引く。同じ名前（本名・別名）が無ければ、**末尾の告知を除いた名前**が同じ人を引く。
 * 「名前@C105 土曜東A-01a」のように時期で名前が変わる人は、届いた名前にもマスタの名前にも告知が付きうる。
 * 規則は `lookupCreatorIds` と同じで、人物は推測しない（何人いるかは呼び出し側が見る）。
 */
export async function lookupCreatorIdsByStableName(name: string, db: Db): Promise<number[]> {
  const exact = await lookupCreatorIds(name, db);
  if (exact.length > 0) return exact;
  const base = nameWithoutAnnouncement(name);
  const where = { name: { startsWith: base } };
  const [byName, byAlias] = await Promise.all([
    db.creator.findMany({ where, select: { id: true, name: true }, orderBy: { id: 'asc' } }),
    db.creatorAlias.findMany({
      where,
      select: { creatorId: true, name: true },
      orderBy: { creatorId: 'asc' }
    })
  ]);
  const rows = [...byName, ...byAlias.map((a) => ({ id: a.creatorId, name: a.name }))];
  return [
    ...new Set(
      rows.filter((row) => nameWithoutAnnouncement(row.name) === base).map((row) => row.id)
    )
  ];
}

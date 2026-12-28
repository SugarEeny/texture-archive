import type { MasterCsvDb } from '../kind';

/**
 * 取り込みの判断に使うタグの全体像。
 *
 * **母集団は必ず全件**。CSV に出てこない行も不変条件の検査に要る
 * （「CSV に無い行の title と、CSV で足した別名がぶつかる」は、絞り込むと見えない）。
 * 別名と件数は `GET /tags` と同じく select に相乗りさせて 1 クエリで取る（N+1 を作らない）。
 */

export interface TagSnapshotRow {
  id: number;
  title: string;
  categoryId: number | null;
  primaryParentId: number | null;
  /** TagRelation の親。primaryParentId とは独立した表なので別に持つ */
  parentIds: number[];
  aliases: string[];
  usageCount: number;
}

export interface TagSnapshot {
  rows: TagSnapshotRow[];
  byId: Map<number, TagSnapshotRow>;
  categoryNameById: Map<number, string>;
  /** 名前 → id。照合は両側を NFC に寄せてから引く */
  categoryIdByName: Map<string, number>;
}

/** カテゴリー名の照合キー。書き込み側（tagCategories）と同じ規則を1本に保つ */
export function normalizeCategoryName(value: string): string {
  return value.trim().normalize('NFC');
}

export async function loadTagSnapshot(db: MasterCsvDb): Promise<TagSnapshot> {
  const [tags, categories] = await Promise.all([
    db.tag.findMany({
      select: {
        id: true,
        title: true,
        categoryId: true,
        primaryParentId: true,
        parents: { select: { parentId: true } },
        aliases: { select: { name: true } },
        _count: { select: { contentTagAssignments: true } }
      },
      orderBy: { id: 'asc' }
    }),
    db.tagCategory.findMany({ select: { id: true, name: true } })
  ]);

  const rows: TagSnapshotRow[] = tags.map((t) => ({
    id: t.id,
    title: t.title,
    categoryId: t.categoryId,
    primaryParentId: t.primaryParentId,
    parentIds: t.parents.map((p) => p.parentId).sort((a, b) => a - b),
    aliases: t.aliases.map((a) => a.name).sort(),
    usageCount: t._count.contentTagAssignments
  }));

  const categoryNameById = new Map<number, string>();
  const categoryIdByName = new Map<string, number>();
  for (const category of categories) {
    categoryNameById.set(category.id, category.name);
    categoryIdByName.set(normalizeCategoryName(category.name), category.id);
  }
  return {
    rows,
    byId: new Map(rows.map((r) => [r.id, r])),
    categoryNameById,
    categoryIdByName
  };
}

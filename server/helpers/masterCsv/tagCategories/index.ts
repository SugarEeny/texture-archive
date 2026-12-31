import type { CsvCells, MasterCsvColumn } from '../dto';
import type { MasterCsvDb, MasterCsvKind } from '../kind';
import { planTagCategories } from './planTagCategories';

/**
 * タグカテゴリーの CSV 種目。
 *
 * 件数は少ないが、**レジストリが本当に拡張点として機能するかを 2 件目で確かめる**ための種目でもある。
 * タグと違って `TagCategory.name` は NOT NULL + UNIQUE なので、
 * 中間状態の退避に NULL が使えない（→ `commitTagCategories` のセンチネル 2 パス）。
 */

export const TAG_CATEGORY_CSV_COLUMNS: readonly MasterCsvColumn[] = [
  { key: 'id', role: 'key' },
  { key: 'name', role: 'writable' },
  { key: 'auto_split', role: 'writable' },
  { key: 'tag_count', role: 'readonly' }
];

export interface TagCategoryRow {
  id: number;
  name: string;
  /** 括弧の中に来たら分ける分類か（`autoSplitTags.ts`）。CSV では `true` か空欄 */
  autoSplit: boolean;
  tagCount: number;
}

export interface TagCategorySnapshot {
  rows: TagCategoryRow[];
  byId: Map<number, TagCategoryRow>;
}

export async function loadTagCategorySnapshot(db: MasterCsvDb): Promise<TagCategorySnapshot> {
  const categories = await db.tagCategory.findMany({
    select: { id: true, name: true, autoSplit: true, _count: { select: { tags: true } } },
    orderBy: { id: 'asc' }
  });
  const rows = categories.map((c) => ({
    id: c.id,
    name: c.name,
    autoSplit: c.autoSplit,
    tagCount: c._count.tags
  }));
  return { rows, byId: new Map(rows.map((r) => [r.id, r])) };
}

/** 書き出し・差分の旧値・未変更判定が通る 1 本（タグの `tagToCells` と同じ役割） */
export function categoryToCells(row: TagCategoryRow): CsvCells {
  return {
    id: String(row.id),
    name: row.name.includes('\r') ? row.name.replace(/\r\n?/g, '\n') : row.name,
    auto_split: row.autoSplit ? 'true' : '',
    tag_count: String(row.tagCount)
  };
}

export function categoryRowsToCsv(snapshot: TagCategorySnapshot): string[][] {
  const keys = TAG_CATEGORY_CSV_COLUMNS.map((c) => c.key);
  return [
    [...keys],
    ...snapshot.rows.map((row) => {
      const cells = categoryToCells(row);
      return keys.map((key) => cells[key] ?? '');
    })
  ];
}

export const tagCategoriesCsvKind: MasterCsvKind = {
  id: 'tag-categories',
  filePrefix: 'ta-tag-categories',
  label: 'タグカテゴリー',
  columns: TAG_CATEGORY_CSV_COLUMNS,
  exportRows: async (db) => categoryRowsToCsv(await loadTagCategorySnapshot(db)),
  plan: planTagCategories
};

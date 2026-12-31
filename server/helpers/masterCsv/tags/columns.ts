import type { CsvCells, MasterCsvColumn, MasterCsvDiffField, MasterCsvRef } from '../dto';
import { joinList, splitList } from '../csvRecords';
import type { TagSnapshot, TagSnapshotRow } from './snapshot';

/**
 * タグ 1 件 → CSV の 9 列。
 *
 * **書き出し・差分の旧値・未変更判定の 3 つが、必ずこの 1 本を通る。**
 * 3 者が一致することが「書き出したファイルを無編集で戻したら変更なしで通る」
 * （往復の不動点性）の唯一の根拠。別々に組んだ瞬間に表現の違いだけで差分が出る。
 */

export const TAG_CSV_COLUMNS: readonly MasterCsvColumn[] = [
  { key: 'id', role: 'key' },
  { key: 'title', role: 'writable' },
  { key: 'category', role: 'writable' },
  { key: 'aliases', role: 'writable' },
  { key: 'parent_ids', role: 'writable' },
  { key: 'primary_parent_id', role: 'writable' },
  { key: 'parent_titles', role: 'readonly' },
  { key: 'primary_parent_title', role: 'readonly' },
  { key: 'usage_count', role: 'readonly' }
];

/**
 * セル値から CR を追い出す。
 *
 * `parseCsv` はセル内の CR / CRLF を `\n` に揃えるので、`\r` を含む値をそのまま書き出すと
 * **無編集の往復で差分が出て**、しかも制御文字として弾かれ all-or-nothing で全部止まる。
 * 表現を決めるこの層で潰しておく。
 */
function cell(value: string): string {
  return value.includes('\r') ? value.replace(/\r\n?/g, '\n') : value;
}

/**
 * 親 id の一覧。**TagRelation の親と primaryParentId の和**を昇順で返す。
 *
 * `helpers/tags/applyRemap.ts` は `tags.primary_parent_id` だけを書き替えて対応する
 * `tag_relations` を作らないため、「主たる親はあるが関係が無い」行が実在し得る。
 * 和を取って書き出せば、**書き出したファイルは常に「primary ∈ parent_ids」を満たす**ので、
 * 入口でその条件を課しても無編集の往復が止まらない（欠けた関係を勝手に直しはしない）。
 */
export function tagParentIds(row: TagSnapshotRow): number[] {
  const ids = new Set(row.parentIds);
  if (row.primaryParentId !== null) ids.add(row.primaryParentId);
  return [...ids].sort((a, b) => a - b);
}

export function tagToCells(row: TagSnapshotRow, snapshot: TagSnapshot): CsvCells {
  const parentIds = tagParentIds(row);
  const titleOf = (id: number): string => snapshot.byId.get(id)?.title ?? '';
  return {
    id: String(row.id),
    title: cell(row.title),
    category: cell(
      row.categoryId === null ? '' : (snapshot.categoryNameById.get(row.categoryId) ?? '')
    ),
    aliases: cell(joinList(row.aliases)),
    parent_ids: joinList(parentIds.map(String)),
    primary_parent_id: row.primaryParentId === null ? '' : String(row.primaryParentId),
    parent_titles: cell(joinList(parentIds.map(titleOf))),
    primary_parent_title: cell(row.primaryParentId === null ? '' : titleOf(row.primaryParentId)),
    usage_count: String(row.usageCount)
  };
}

/** 他のタグを ID で指す列 */
const PARENT_REF_COLUMNS: ReadonlySet<string> = new Set(['parent_ids', 'primary_parent_id']);

/**
 * 親の列の差分に、指しているタグの名前を付ける。旧は適用前・新は適用後の名前で引くので、
 * 同じ CSV で親の名前も変えたときに左右が食い違わない
 */
export function parentRefs(
  field: MasterCsvDiffField,
  before: TagSnapshot,
  after: TagSnapshot
): MasterCsvDiffField['refs'] {
  if (!PARENT_REF_COLUMNS.has(field.column)) return undefined;
  const resolve = (value: string, snapshot: TagSnapshot): MasterCsvRef[] =>
    splitList(value).map((part) => {
      const id = Number(part);
      return { id, name: snapshot.byId.get(id)?.title ?? '' };
    });
  return { before: resolve(field.before, before), after: resolve(field.after, after) };
}

/** 書き出し用の行列（1 行目はヘッダ）。列の順序は `TAG_CSV_COLUMNS` が唯一の正 */
export function tagRowsToCsv(snapshot: TagSnapshot): string[][] {
  const keys = TAG_CSV_COLUMNS.map((c) => c.key);
  const header = [...keys];
  const body = snapshot.rows.map((row) => {
    const cells = tagToCells(row, snapshot);
    return keys.map((key) => cells[key] ?? '');
  });
  return [header, ...body];
}

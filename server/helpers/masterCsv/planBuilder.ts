import type {
  CsvCells,
  MasterCsvColumn,
  MasterCsvDiffField,
  MasterCsvDiffRow,
  MasterCsvSummary
} from './dto';

/**
 * 種目に依存しない差分と件数の組み立て。
 *
 * 比較するのは **`writable` の列だけ**。鍵（id）は同一性そのものなので比較の対象ではなく、
 * 表示専用列は取り込みで反映しないので差分に出すと嘘になる（違いは警告で伝える）。
 *
 * 「変わらない行は 1 文も発行しない」という書き込み側の性質は、ここで `fields` が空になることが
 * 根拠になる。`before` と `after` は同じ `xxxToCells()` から作られている必要がある
 * （別々に組むと、表現の違いだけで差分が出て往復の不動点性が壊れる）。
 */

export interface PlanEntry {
  line: number;
  id: number | null;
  /** 人が行を見分けるための表示名 */
  label: string;
  /** 既存行の現在値。新規行は null */
  before: CsvCells | null;
  after: CsvCells;
}

export interface PlanBuildResult {
  summary: MasterCsvSummary;
  diffs: MasterCsvDiffRow[];
  diffTruncated: number;
  changedColumnCounts: Record<string, number>;
}

function withRefs(field: MasterCsvDiffField, refs: MasterCsvDiffField['refs']): MasterCsvDiffField {
  return refs ? { ...field, refs } : field;
}

export function buildPlan(
  entries: readonly PlanEntry[],
  columns: readonly MasterCsvColumn[],
  options: {
    untouched: number;
    maxDiffRows: number;
    /** 他のレコードを ID で指す列なら、その名前を返す。画面に出す差分にだけ使う */
    refsOf?: (field: MasterCsvDiffField) => MasterCsvDiffField['refs'];
  }
): PlanBuildResult {
  const writable = columns.filter((c) => c.role === 'writable').map((c) => c.key);
  const changedColumnCounts: Record<string, number> = {};
  const diffs: MasterCsvDiffRow[] = [];
  let created = 0;
  let updated = 0;
  let unchanged = 0;
  let diffTruncated = 0;

  for (const entry of entries) {
    const fields = writable
      .map((column) => ({
        column,
        before: entry.before?.[column] ?? '',
        after: entry.after[column] ?? ''
      }))
      .filter((f) => f.before !== f.after);

    if (entry.before === null) {
      created++;
    } else if (fields.length === 0) {
      unchanged++;
      continue;
    } else {
      updated++;
      // 件数を数えるのは更新だけ。新規は「変わった」わけではないので、
      // 文字化けや書式変質の検知（1列が全行の一定割合で変わる）を鈍らせない
      for (const field of fields) {
        changedColumnCounts[field.column] = (changedColumnCounts[field.column] ?? 0) + 1;
      }
    }

    if (diffs.length >= options.maxDiffRows) {
      diffTruncated++;
      continue;
    }
    diffs.push({
      line: entry.line,
      id: entry.id,
      label: entry.label,
      fields: fields.map((field) => withRefs(field, options.refsOf?.(field)))
    });
  }

  return {
    summary: { created, updated, unchanged, untouched: options.untouched },
    diffs,
    diffTruncated,
    changedColumnCounts
  };
}

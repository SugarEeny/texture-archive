import { HttpError } from '../../HttpError';
import { parseCsv } from '../../csv/parseCsv';
import { MASTER_CSV_LIMITS, type MasterCsvRowError, type MasterCsvSkippedRow } from '../dto';
import { parseIdCell, toCsvRecords } from '../csvRecords';
import { buildPlan, type PlanEntry } from '../planBuilder';
import type { MasterCsvDb, MasterCsvPlan } from '../kind';
import { normalizeCategoryName } from '../tags/snapshot';
import {
  TAG_CATEGORY_CSV_COLUMNS,
  categoryToCells,
  loadTagCategorySnapshot,
  type TagCategoryRow,
  type TagCategorySnapshot
} from './index';
import { commitTagCategories, type CategoryWrite } from './commit';

/** 下見と取り込みが必ず通る 1 本（タグ側の `planTags` と同じ役割） */

interface CategoryDraft {
  line: number;
  id: number | null;
  name: string;
  autoSplit: boolean;
}

/** `true` か空欄（`false` も空欄と同じ）。Excel が大文字にするので大小は問わない。読めなければ null */
function parseAutoSplit(value: string): boolean | null {
  const text = value.trim().toLowerCase();
  if (text === 'true') return true;
  return text === '' || text === 'false' ? false : null;
}

function checkName(name: string, line: number, errors: MasterCsvRowError[]): void {
  if (name === '') {
    errors.push({ line, column: 'name', message: 'カテゴリー名は必須です' });
    return;
  }
  if ([...name].length > MASTER_CSV_LIMITS.maxTitleLength) {
    errors.push({
      line,
      column: 'name',
      message: `カテゴリー名が長すぎます（上限${MASTER_CSV_LIMITS.maxTitleLength}文字）`
    });
  }
}

/**
 * 適用後の状態で名前が一意かを見る。
 *
 * タグ側と違って「適用前からある重複」は存在し得ない（`TagCategory.name` が UNIQUE なので
 * DB が受け付けない）。したがって適用前との差分を取る必要が無く、見つかった重複は全てエラー。
 */
function validateNames(
  snapshot: TagCategorySnapshot,
  drafts: readonly CategoryDraft[]
): MasterCsvRowError[] {
  const finalNames = new Map<number, { name: string; line: number | null }>(
    snapshot.rows.map((r) => [r.id, { name: r.name, line: null }])
  );
  let fake = 0;
  for (const draft of drafts) {
    finalNames.set(draft.id ?? --fake, { name: draft.name, line: draft.line });
  }
  const byName = new Map<string, (number | null)[]>();
  for (const value of finalNames.values()) {
    const list = byName.get(value.name);
    if (list) list.push(value.line);
    else byName.set(value.name, [value.line]);
  }
  const errors: MasterCsvRowError[] = [];
  for (const [name, memberLines] of byName) {
    if (memberLines.length < 2) continue;
    const lines = memberLines.filter((l): l is number => l !== null);
    errors.push({
      line: lines.length > 0 ? Math.min(...lines) : null,
      column: 'name',
      message: `同じ名前のカテゴリーが複数あります: ${name}`
    });
  }
  return errors;
}

/** 登録済みの名前の新規の行を取り分ける。「登録済み」の決め方はタグ側（`skipRegisteredTags`）と同じ */
function skipRegisteredCategories(
  snapshot: TagCategorySnapshot,
  drafts: readonly CategoryDraft[]
): { kept: CategoryDraft[]; skipped: MasterCsvSkippedRow[] } {
  const editedNames = new Map(drafts.filter((d) => d.id !== null).map((d) => [d.id, d.name]));
  const byName = new Map(
    snapshot.rows
      .filter((row) => (editedNames.get(row.id) ?? row.name) === row.name)
      .map((row) => [row.name, row])
  );
  const kept: CategoryDraft[] = [];
  const skipped: MasterCsvSkippedRow[] = [];
  for (const draft of drafts) {
    const existing = draft.id === null ? byName.get(draft.name) : undefined;
    if (existing) {
      skipped.push({
        line: draft.line,
        label: draft.name,
        reason: 'same',
        existing: { id: existing.id, name: existing.name }
      });
    } else {
      kept.push(draft);
    }
  }
  return { kept, skipped };
}

export async function planTagCategories(db: MasterCsvDb, csv: string): Promise<MasterCsvPlan> {
  const parsed = parseCsv(csv);
  if (!parsed.ok) {
    throw new HttpError(400, `${parsed.message}（${parsed.line}行目 ${parsed.column}列目）`);
  }
  const snapshot = await loadTagCategorySnapshot(db);
  const maxRows = Math.min(
    MASTER_CSV_LIMITS.hardMaxRows,
    snapshot.rows.length + MASTER_CSV_LIMITS.maxNewRows
  );
  const {
    rows,
    ignoredColumns,
    errors: rowErrors
  } = toCsvRecords(parsed.records, TAG_CATEGORY_CSV_COLUMNS, { maxRows });

  const errors: MasterCsvRowError[] = [...rowErrors];
  const warnings: MasterCsvRowError[] = [];
  const parsedDrafts: CategoryDraft[] = [];
  const seenIds = new Map<number, number>();
  const touchedIds: number[] = [];

  for (const row of rows) {
    const id = parseIdCell(row.get('id'));
    if (id === 'invalid') {
      errors.push({
        line: row.line,
        column: 'id',
        message: `id が数値ではありません: ${row.get('id').trim()}`
      });
      continue;
    }
    const existing = id === null ? undefined : snapshot.byId.get(id);
    if (id !== null && !existing) {
      errors.push({ line: row.line, column: 'id', message: `id ${id} のカテゴリーは存在しません` });
      continue;
    }
    if (id !== null) {
      const firstLine = seenIds.get(id);
      if (firstLine !== undefined) {
        errors.push({
          line: row.line,
          column: 'id',
          message: `id ${id}（${existing?.name ?? ''}）が複数の行にあります（${firstLine}行目と${row.line}行目）`
        });
        continue;
      }
      seenIds.set(id, row.line);
      touchedIds.push(id);
    }

    const current = existing ? categoryToCells(existing) : null;
    // 未変更セルは再解析しない（タグ側と同じ規則）
    const nameChanged = row.has('name') && (current === null || row.get('name') !== current.name);
    const name = nameChanged ? normalizeCategoryName(row.get('name')) : (existing?.name ?? '');
    if (nameChanged || existing === undefined) checkName(name, row.line, errors);
    if (existing === undefined && !row.has('name')) {
      errors.push({ line: row.line, column: 'name', message: '新しい行には name 列が必要です' });
    }
    if (existing && row.has('tag_count') && row.get('tag_count') !== current?.tag_count) {
      warnings.push({
        line: row.line,
        column: 'tag_count',
        message: 'tag_count は表示専用なので、書き換えても反映されません'
      });
    }
    const autoSplit = row.has('auto_split')
      ? parseAutoSplit(row.get('auto_split'))
      : (existing?.autoSplit ?? false);
    if (autoSplit === null) {
      errors.push({
        line: row.line,
        column: 'auto_split',
        message: `auto_split は true か空欄で書いてください: ${row.get('auto_split').trim()}`
      });
    }
    parsedDrafts.push({ line: row.line, id, name, autoSplit: autoSplit ?? false });
  }

  const { kept: drafts, skipped } = skipRegisteredCategories(snapshot, parsedDrafts);
  const involvedIds = [...new Set([...touchedIds, ...skipped.map((s) => s.existing.id)])];
  errors.push(...validateNames(snapshot, drafts));

  let fake = 0;
  const entries: PlanEntry[] = drafts.map((draft) => {
    const existing = draft.id === null ? undefined : snapshot.byId.get(draft.id);
    const after: TagCategoryRow = {
      id: draft.id ?? --fake,
      name: draft.name,
      autoSplit: draft.autoSplit,
      tagCount: existing?.tagCount ?? 0
    };
    return {
      line: draft.line,
      id: draft.id,
      label: draft.name,
      before: existing ? categoryToCells(existing) : null,
      after: categoryToCells(after)
    };
  });
  const built = buildPlan(entries, TAG_CATEGORY_CSV_COLUMNS, {
    untouched: snapshot.rows.length - involvedIds.length,
    maxDiffRows: MASTER_CSV_LIMITS.maxDiffRows
  });

  const updates: CategoryWrite[] = drafts
    .filter((d): d is CategoryDraft & { id: number } => d.id !== null)
    .map(({ id, name, autoSplit }) => ({ id, name, autoSplit }));
  const creates = drafts
    .filter((d) => d.id === null)
    .map(({ name, autoSplit }) => ({ name, autoSplit }));

  return {
    ...built,
    errors,
    warnings,
    skipped,
    ignoredColumns,
    touchedIds: involvedIds,
    commit: (tx) => commitTagCategories(tx, updates, creates, snapshot)
  };
}

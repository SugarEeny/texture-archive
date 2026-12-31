import { HttpError } from '../../HttpError';
import { parseCsv } from '../../csv/parseCsv';
import { MASTER_CSV_LIMITS, type MasterCsvRowError } from '../dto';
import { toCsvRecords, type MasterCsvRow } from '../csvRecords';
import { buildPlan, type PlanEntry } from '../planBuilder';
import type { MasterCsvDb, MasterCsvPlan } from '../kind';
import { TAG_CSV_COLUMNS, parentRefs, tagToCells } from './columns';
import { parseTagRow, type TagDraft } from './parseTagRow';
import { skipRegisteredTags } from './skipRegistered';
import { validateTagBatch } from './validateTagBatch';
import { commitTags } from './commitTags';
import { loadTagSnapshot, type TagSnapshot, type TagSnapshotRow } from './snapshot';

/**
 * タグ CSV の下見と取り込みが**必ず通る 1 本**。
 *
 * 取り込みはこの関数をトランザクションの中でもう一度通し、返ってきた `commit(tx)` を呼ぶだけ。
 * 下見と実行で別の関数を通ると「下見は通ったのに実行で落ちる」が生まれる
 * （`routes/tags/remap.ts` が同じ理由で 1 本にしている）。
 */

/** 適用後の姿を `tagToCells` へ渡せる形にする。書き出しと同じ関数を通すのが要 */
function draftToRow(
  draft: TagDraft,
  fallbackId: number,
  existing?: TagSnapshotRow
): TagSnapshotRow {
  return {
    id: draft.id ?? fallbackId,
    title: draft.title,
    categoryId: draft.categoryId,
    primaryParentId: draft.primaryParentId,
    parentIds: draft.parentIds,
    aliases: draft.aliases,
    usageCount: existing?.usageCount ?? 0
  };
}

/** 差分の「新」側を出すための、適用後のスナップショット（親の名前も最終値で解決される） */
function buildFinalSnapshot(snapshot: TagSnapshot, drafts: readonly TagDraft[]): TagSnapshot {
  const byId = new Map(snapshot.rows.map((row) => [row.id, row]));
  let nextFake = 0;
  for (const draft of drafts) {
    const id = draft.id ?? --nextFake;
    byId.set(id, draftToRow(draft, id, draft.id === null ? undefined : byId.get(draft.id)));
  }
  return { ...snapshot, rows: [...byId.values()], byId };
}

/**
 * 未知のカテゴリー名を**名前ごとに 1 件**へ畳む。
 * 同じ名前が何百行にも並ぶので、行ごとに出すとエラー一覧が読めなくなる。
 */
function collapseUnknownCategories(
  found: ReadonlyArray<{ line: number; name: string }>
): MasterCsvRowError[] {
  const byName = new Map<string, number[]>();
  for (const item of found) {
    const lines = byName.get(item.name);
    if (lines) lines.push(item.line);
    else byName.set(item.name, [item.line]);
  }
  return [...byName.entries()].map(([name, lines]) => {
    const head = lines.slice(0, 5).join(', ');
    const rest = lines.length > 5 ? ` ほか${lines.length - 5}行` : '';
    return {
      line: lines[0] ?? null,
      column: 'category',
      message:
        `カテゴリー「${name}」は存在しません（${head}行目${rest}）。` +
        'カテゴリー名を変更した場合はタグ CSV を書き出し直してください'
    };
  });
}

/** 表示専用列が現在値と違う行を警告にする（取り込みは阻害しない） */
function readonlyWarnings(
  row: MasterCsvRow,
  existing: TagSnapshotRow,
  snapshot: TagSnapshot
): MasterCsvRowError[] {
  const current = tagToCells(existing, snapshot);
  return TAG_CSV_COLUMNS.filter((c) => c.role === 'readonly' && row.has(c.key))
    .filter((c) => row.get(c.key) !== current[c.key])
    .map((c) => ({
      line: row.line,
      column: c.key,
      message: `${c.key} は表示専用なので、書き換えても反映されません`
    }));
}

export async function planTags(db: MasterCsvDb, csv: string): Promise<MasterCsvPlan> {
  const parsed = parseCsv(csv);
  if (!parsed.ok) {
    throw new HttpError(400, `${parsed.message}（${parsed.line}行目 ${parsed.column}列目）`);
  }
  const snapshot = await loadTagSnapshot(db);
  // 上限は既存件数から毎回導出する。固定値だと「自分が書き出したファイルを読み戻せない」が起きる
  const maxRows = Math.min(
    MASTER_CSV_LIMITS.hardMaxRows,
    snapshot.rows.length + MASTER_CSV_LIMITS.maxNewRows
  );
  const {
    rows,
    ignoredColumns,
    errors: rowErrors
  } = toCsvRecords(parsed.records, TAG_CSV_COLUMNS, {
    maxRows
  });

  const errors: MasterCsvRowError[] = [...rowErrors];
  const warnings: MasterCsvRowError[] = [];
  const parsedDrafts: TagDraft[] = [];
  const unknownCategories: { line: number; name: string }[] = [];
  const seenIds = new Map<number, number>();
  const touchedIds: number[] = [];

  for (const row of rows) {
    const result = parseTagRow(row, snapshot);
    errors.push(...result.errors);
    if (result.unknownCategory !== null) {
      unknownCategories.push({ line: row.line, name: result.unknownCategory });
    }
    if (!result.draft) continue;

    const id = result.draft.id;
    if (id !== null) {
      const firstLine = seenIds.get(id);
      if (firstLine !== undefined) {
        errors.push({
          line: row.line,
          column: 'id',
          message: `id ${id}（${snapshot.byId.get(id)?.title ?? ''}）が複数の行にあります（${firstLine}行目と${row.line}行目）`
        });
        continue;
      }
      seenIds.set(id, row.line);
      touchedIds.push(id);
      const existing = snapshot.byId.get(id);
      if (existing) warnings.push(...readonlyWarnings(row, existing, snapshot));
    }
    parsedDrafts.push(result.draft);
  }
  const { kept: drafts, skipped } = skipRegisteredTags(snapshot, parsedDrafts);
  // 飛ばす行のカテゴリーは使わないので、無くても止めない
  const skippedLines = new Set(skipped.map((s) => s.line));
  errors.push(
    ...collapseUnknownCategories(unknownCategories.filter((c) => !skippedLines.has(c.line)))
  );
  const involvedIds = [...new Set([...touchedIds, ...skipped.map((s) => s.existing.id)])];

  const batch = validateTagBatch(snapshot, drafts);
  errors.push(...batch.errors);
  warnings.push(...batch.warnings);

  const finalSnapshot = buildFinalSnapshot(snapshot, drafts);
  let nextFake = 0;
  const entries: PlanEntry[] = drafts.map((draft) => {
    const id = draft.id ?? --nextFake;
    const existing = draft.id === null ? undefined : snapshot.byId.get(draft.id);
    return {
      line: draft.line,
      id: draft.id,
      label: draft.title,
      before: existing ? tagToCells(existing, snapshot) : null,
      after: tagToCells(finalSnapshot.byId.get(id) as TagSnapshotRow, finalSnapshot)
    };
  });
  const built = buildPlan(entries, TAG_CSV_COLUMNS, {
    untouched: snapshot.rows.length - involvedIds.length,
    maxDiffRows: MASTER_CSV_LIMITS.maxDiffRows,
    refsOf: (field) => parentRefs(field, snapshot, finalSnapshot)
  });

  return {
    ...built,
    errors,
    warnings,
    skipped,
    ignoredColumns,
    touchedIds: involvedIds,
    commit: (tx) => commitTags(tx, drafts, snapshot)
  };
}

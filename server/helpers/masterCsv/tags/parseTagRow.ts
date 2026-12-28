import { MASTER_CSV_LIMITS, type CsvCells, type MasterCsvRowError } from '../dto';
import { parseIdCell, splitList, type MasterCsvRow } from '../csvRecords';
import { tagParentIds, tagToCells } from './columns';
import { normalizeCategoryName, type TagSnapshot, type TagSnapshotRow } from './snapshot';

/**
 * CSV の 1 行を「適用後のあるべきタグ」へ解析する。
 *
 * 設計の要は **未変更セルを再解析しないこと**。既存行の各セルは、書き出しと同じ
 * `tagToCells()` が返す現在値と文字列比較し、一致したセルは**書式検証もパースもせず
 * 現在の DB 値をそのまま採る**。
 *
 * これが無いと、現行 API が作れてしまう歪み（別名に区切り文字を含む・NFD の名前・制御文字入りの
 * title）が入口で弾かれ、all-or-nothing と噛み合って**機能が永久に使えなくなる**。
 * 人が触っていない行の既存の歪みを、人質に取らない。
 */

export interface TagDraft {
  line: number;
  /** null なら新規作成 */
  id: number | null;
  title: string;
  categoryId: number | null;
  aliases: string[];
  parentIds: number[];
  primaryParentId: number | null;
}

export interface ParseTagRowResult {
  draft: TagDraft | null;
  errors: MasterCsvRowError[];
  /**
   * 未知のカテゴリー名。**ここではエラーにしない** — 同じ名前が何百行にも並ぶので、
   * 呼び出し側が名前ごとに 1 件へ畳んでからエラーにする。
   */
  unknownCategory: string | null;
}

/** 表計算がセルへ落とすエラー値。正当なタグ名としてあり得ないので誤検知が実質ゼロ */
const SPREADSHEET_ERROR = /^#(NAME\?|REF!|VALUE!|DIV\/0!|N\/A|NULL!|NUM!)$/;

/**
 * TAB 以外の C0 制御文字と DEL を含むか。
 * セル内改行で紛れ込むと表示も検索も壊れる。正規表現リテラルに制御文字を直接書くと
 * ソースが読めなくなるのでコードポイントで判定する。
 */
function hasControlChar(value: string): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 0x09) continue;
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function err(line: number, column: string | null, message: string): MasterCsvRowError {
  return { line, column, message };
}

/** 変更されたテキストセルにだけ課す検査（未変更セルはここを通らない） */
function checkText(value: string, limit: number, what: string): string | null {
  if (SPREADSHEET_ERROR.test(value)) return `${what}に表計算のエラー値（${value}）が入っています`;
  if (hasControlChar(value)) return `${what}に使えない制御文字が含まれています`;
  if ([...value].length > limit) return `${what}が長すぎます（上限${limit}文字）`;
  return null;
}

function parseTitle(raw: string, line: number, errors: MasterCsvRowError[]): string {
  // 引く側（tagResolver / entityResolver）が NFC でしか照合しないため保存も NFC へ寄せる。
  // ただし大小は畳まない（Tag.title の @@unique と揃える）
  const title = raw.trim().normalize('NFC');
  if (title === '') {
    errors.push(err(line, 'title', 'タグ名は必須です'));
    return title;
  }
  const problem = checkText(title, MASTER_CSV_LIMITS.maxTitleLength, 'タグ名');
  if (problem) errors.push(err(line, 'title', problem));
  return title;
}

function parseAliases(raw: string, line: number, errors: MasterCsvRowError[]): string[] {
  const seen = new Set<string>();
  const aliases: string[] = [];
  for (const part of splitList(raw)) {
    const name = part.normalize('NFC');
    if (seen.has(name)) continue;
    seen.add(name);
    const problem = checkText(name, MASTER_CSV_LIMITS.maxAliasLength, '別名');
    if (problem) errors.push(err(line, 'aliases', problem));
    aliases.push(name);
  }
  if (aliases.length > MASTER_CSV_LIMITS.maxAliasesPerRow) {
    errors.push(
      err(line, 'aliases', `別名が多すぎます（上限${MASTER_CSV_LIMITS.maxAliasesPerRow}個）`)
    );
  }
  return aliases;
}

function parseParentIds(
  raw: string,
  ctx: { line: number; selfId: number | null; snapshot: TagSnapshot },
  errors: MasterCsvRowError[]
): number[] {
  const ids = new Set<number>();
  for (const part of splitList(raw)) {
    const id = parseIdCell(part);
    if (id === null || id === 'invalid') {
      errors.push(err(ctx.line, 'parent_ids', `親タグの id が数値ではありません: ${part}`));
      continue;
    }
    if (id === ctx.selfId) {
      errors.push(err(ctx.line, 'parent_ids', '自分自身を親にはできません'));
      continue;
    }
    // 新規行はまだ id を持たないので、新規行同士の親子は張れない（決定14）
    if (!ctx.snapshot.byId.has(id)) {
      errors.push(
        err(
          ctx.line,
          'parent_ids',
          `親タグ id ${id} は存在しません（新しく作る行は親にできません）`
        )
      );
      continue;
    }
    ids.add(id);
  }
  if (ids.size > MASTER_CSV_LIMITS.maxParentsPerRow) {
    errors.push(
      err(ctx.line, 'parent_ids', `親が多すぎます（上限${MASTER_CSV_LIMITS.maxParentsPerRow}個）`)
    );
  }
  return [...ids].sort((a, b) => a - b);
}

/** 列があって現在値と違うときだけ true（＝解析と検証をする） */
function changed(row: MasterCsvRow, column: string, current: CsvCells | null): boolean {
  if (!row.has(column)) return false;
  if (current === null) return true;
  return row.get(column) !== current[column];
}

function resolveId(
  row: MasterCsvRow,
  snapshot: TagSnapshot,
  errors: MasterCsvRowError[]
): { id: number | null; existing: TagSnapshotRow | null } | null {
  const id = parseIdCell(row.get('id'));
  if (id === 'invalid') {
    errors.push(err(row.line, 'id', `id が数値ではありません: ${row.get('id').trim()}`));
    return null;
  }
  if (id === null) return { id: null, existing: null };
  const existing = snapshot.byId.get(id);
  if (!existing) {
    errors.push(err(row.line, 'id', `id ${id} のタグは存在しません`));
    return null;
  }
  return { id, existing };
}

function checkPrimaryParent(
  ctx: { line: number; id: number | null; primaryParentId: number | null; parentIds: number[] },
  snapshot: TagSnapshot,
  errors: MasterCsvRowError[]
): void {
  const { primaryParentId } = ctx;
  if (primaryParentId === null) return;
  if (primaryParentId === ctx.id) {
    errors.push(err(ctx.line, 'primary_parent_id', '自分自身を親にはできません'));
    return;
  }
  if (ctx.parentIds.includes(primaryParentId)) return;
  // 黙って null にすると、片方の列だけ直したときに階層が静かに外れる
  const parentLabel = snapshot.byId.get(primaryParentId)?.title ?? String(primaryParentId);
  errors.push(
    err(
      ctx.line,
      'primary_parent_id',
      `主たる親（${parentLabel}）が親一覧に含まれていません。parent_ids と primary_parent_id の両方を揃えてください`
    )
  );
}

export function parseTagRow(row: MasterCsvRow, snapshot: TagSnapshot): ParseTagRowResult {
  const errors: MasterCsvRowError[] = [];
  const resolved = resolveId(row, snapshot, errors);
  if (!resolved) return { draft: null, errors, unknownCategory: null };

  const { id, existing } = resolved;
  const current = existing ? tagToCells(existing, snapshot) : null;
  let unknownCategory: string | null = null;

  const title = changed(row, 'title', current)
    ? parseTitle(row.get('title'), row.line, errors)
    : (existing?.title ?? '');
  if (existing === null && !row.has('title')) {
    errors.push(err(row.line, 'title', '新しい行には title 列が必要です'));
  }

  let categoryId = existing?.categoryId ?? null;
  if (changed(row, 'category', current)) {
    const name = normalizeCategoryName(row.get('category'));
    const found = name === '' ? null : snapshot.categoryIdByName.get(name);
    if (found === undefined) unknownCategory = name;
    categoryId = found ?? null;
  }

  const aliases = changed(row, 'aliases', current)
    ? parseAliases(row.get('aliases'), row.line, errors)
    : (existing?.aliases ?? []);
  // 自分の名前を自分の別名にはできない（同じ文字列が title と別名の両方に立つ）
  if (title !== '' && aliases.includes(title)) {
    errors.push(err(row.line, 'aliases', 'タグ名と同じ別名は登録できません'));
  }

  const parentIds = changed(row, 'parent_ids', current)
    ? parseParentIds(row.get('parent_ids'), { line: row.line, selfId: id, snapshot }, errors)
    : // 未変更セルの「現在値」は tagToCells が出す**和**（primary ∈ parent_ids）なので、
      // 生の TagRelation ではなく同じ和を採る。ここを揃えないと
      // 「主たる親はあるが関係が無い」既存行が、自分では直せないエラーで止まる
      existing
      ? tagParentIds(existing)
      : [];

  let primaryParentId = existing?.primaryParentId ?? null;
  if (changed(row, 'primary_parent_id', current)) {
    const parsed = parseIdCell(row.get('primary_parent_id'));
    if (parsed === 'invalid') {
      errors.push(err(row.line, 'primary_parent_id', '主たる親の id が数値ではありません'));
    } else {
      primaryParentId = parsed;
    }
  }
  checkPrimaryParent({ line: row.line, id, primaryParentId, parentIds }, snapshot, errors);

  const draft: TagDraft = {
    line: row.line,
    id,
    title,
    categoryId,
    aliases,
    parentIds,
    primaryParentId
  };
  return { draft: errors.length > 0 ? null : draft, errors, unknownCategory };
}

import { HttpError } from '../HttpError';
import type { CsvRecord } from '../csv/parseCsv';
import type { MasterCsvColumn, MasterCsvRowError } from './dto';
import { MASTER_CSV_LIST_SEPARATOR } from './dto';

/**
 * パース済みの CSV を「列名で引ける行」に変える。
 *
 * ここが決めているのは **「列が無い = その属性を触らない / 列があって空 = クリア」** という
 * 意味論（`tags/crud.ts` の PUT が undefined と [] で表しているものを、列の有無に写す）。
 * 必須は `id` 列だけなので、2 列だけのシートを送る運用が成立する。
 */

export interface MasterCsvRow {
  /** 物理行番号（ヘッダ = 1 行目） */
  line: number;
  /** その列が CSV に存在するか。false なら「触らない」 */
  has(column: string): boolean;
  /** 列の値。存在しない列は空文字（呼ぶ前に has で判定すること） */
  get(column: string): string;
}

export interface CsvRecordsResult {
  rows: MasterCsvRow[];
  /** ヘッダにあった既知の列 */
  presentColumns: ReadonlySet<string>;
  /** 既知でない非空のヘッダ列。無視するが下見で必ず見せる */
  ignoredColumns: string[];
  /** セル数不一致など、行単位で落ちたもの */
  errors: MasterCsvRowError[];
}

/**
 * ヘッダ名の照合キー。前後の空白（NBSP と U+FEFF を含む。JS の trim は両方を落とす）を
 * 取り除き、大小を畳む。
 */
function headerKey(raw: string): string {
  return raw.trim().toLowerCase();
}

function assertNoDuplicateHeaders(keys: readonly string[]): void {
  const seen = new Set<string>();
  for (const key of keys) {
    if (key === '') continue;
    if (seen.has(key)) {
      throw new HttpError(400, `列名が重複しています: ${key}`);
    }
    seen.add(key);
  }
}

/**
 * @param records `parseCsv` の結果（1 件目をヘッダとして扱う）
 * @param columns 種目の列定義
 * @param maxRows データ行の上限（`min(hardMaxRows, 既存件数 + maxNewRows)` を渡す）
 * @throws HttpError(400) ヘッダ不正 / データ行なし / 行数超過
 */
export function toCsvRecords(
  records: readonly CsvRecord[],
  columns: readonly MasterCsvColumn[],
  options: { maxRows: number }
): CsvRecordsResult {
  const header = records[0];
  if (!header) {
    throw new HttpError(400, 'ファイルが空です');
  }
  const body = records.slice(1);
  if (body.length === 0) {
    throw new HttpError(400, 'データ行がありません');
  }
  if (body.length > options.maxRows) {
    throw new HttpError(
      400,
      `行が多すぎます（${body.length}行 / 上限${options.maxRows}行）。分けて取り込んでください`
    );
  }

  const keys = header.cells.map(headerKey);
  assertNoDuplicateHeaders(keys);

  const known = new Map(columns.map((c) => [c.key, c]));
  const positions = new Map<string, number>();
  const ignoredColumns: string[] = [];
  keys.forEach((key, index) => {
    // 空ヘッダ列は Excel が付ける末尾の空列。位置は数えたまま、中身だけ捨てる
    if (key === '') return;
    if (known.has(key)) {
      positions.set(key, index);
      return;
    }
    ignoredColumns.push(header.cells[index]?.trim() ?? key);
  });

  if (!positions.has('id')) {
    throw new HttpError(400, 'id 列がありません');
  }
  const writable = columns.filter((c) => c.role === 'writable' && positions.has(c.key));
  if (writable.length === 0) {
    throw new HttpError(400, '編集対象の列がありません');
  }

  const rows: MasterCsvRow[] = [];
  const errors: MasterCsvRowError[] = [];
  for (const record of body) {
    // 足りないセルを空で埋めない。埋めると「末尾の列が落ちたファイル」が
    // 親と別名の全消去に化ける
    if (record.cells.length !== header.cells.length) {
      errors.push({
        line: record.line,
        column: null,
        message: `列数が合いません（${record.cells.length}列 / ヘッダは${header.cells.length}列）`
      });
      continue;
    }
    rows.push({
      line: record.line,
      has: (column) => positions.has(column),
      get: (column) => {
        const index = positions.get(column);
        return index === undefined ? '' : (record.cells[index] ?? '');
      }
    });
  }
  return { rows, presentColumns: new Set(positions.keys()), ignoredColumns, errors };
}

/** `A|B|C` を配列へ。前後の空白を落とし、空要素は捨てる（値の正規化は呼び出し側の責任） */
export function splitList(value: string): string[] {
  return value
    .split(MASTER_CSV_LIST_SEPARATOR)
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

/** 配列を `A|B|C` へ。書き出しと未変更判定が同じ表現を使うための1本 */
export function joinList(values: readonly string[]): string {
  return values.join(MASTER_CSV_LIST_SEPARATOR);
}

/**
 * id セルを読む。
 *
 * 表計算は `1` を `1.0` にしたり `1000` を `1,000` にしたりする。
 * それを黙って解釈すると**別の行を更新する**ので、半角数字だけを受け付けて
 * 疑わしいものは全て `'invalid'` に倒す。
 *
 * @returns 空欄なら null（= 新規作成）／正の整数なら number／それ以外は `'invalid'`
 */
export function parseIdCell(value: string): number | null | 'invalid' {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (!/^[0-9]+$/.test(trimmed)) return 'invalid';
  const id = Number(trimmed);
  if (id <= 0 || !Number.isSafeInteger(id)) return 'invalid';
  return id;
}

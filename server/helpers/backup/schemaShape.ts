import type { PrismaClient } from '../prismaClient';

/**
 * DB 復元用のスキーマ形状の読み取りと比較。
 *
 * 「同じ形か」は SQL 文字列（`sqlite_master.sql`）では比べない —
 * `db push` と `migrate deploy` で生成される CREATE 文は空白等が違い得るため、
 * `PRAGMA table_info` / `index_list` / `index_info` から取った構造要素の集合で比較する。
 */

export interface ColumnShape {
  name: string;
  type: string;
  notnull: number;
  dfltValue: string | null;
  pk: number;
}

export interface IndexShape {
  name: string;
  unique: boolean;
  /** インデックスに含まれる列名を定義順で */
  columns: string[];
}

export interface TableShape {
  columns: ColumnShape[];
  indexes: IndexShape[];
}

export interface SchemaShape {
  tables: Record<string, TableShape>;
}

/** PRAGMA に埋め込むための識別子クォート（二重引用符自体はエスケープする） */
function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

// better-sqlite3 アダプタは PRAGMA の INTEGER 列を BigInt で返す（safeIntegers 由来）。
// 桁数の心配が要らない小さな値しか扱わないため、境界で Number() へ寄せてしまう
type PragmaInt = number | bigint;

interface TableInfoRow {
  name: string;
  type: string;
  notnull: PragmaInt;
  dflt_value: string | null;
  pk: PragmaInt;
}

interface IndexListRow {
  name: string;
  unique: PragmaInt;
  /** 'c' = CREATE INDEX 由来。'u'/'pk' は列制約からの自動生成なので比較対象に含めない */
  origin: string;
}

interface IndexInfoRow {
  seqno: PragmaInt;
  name: string | null;
}

async function readIndexShape(db: PrismaClient, index: IndexListRow): Promise<IndexShape> {
  const infoRows = await db.$queryRawUnsafe<IndexInfoRow[]>(
    `PRAGMA index_info(${quoteIdentifier(index.name)})`
  );
  const columns = infoRows
    .slice()
    .sort((a, b) => Number(a.seqno) - Number(b.seqno))
    .map((row) => row.name ?? '');
  return { name: index.name, unique: Number(index.unique) === 1, columns };
}

async function readTableShape(db: PrismaClient, tableName: string): Promise<TableShape> {
  const quoted = quoteIdentifier(tableName);
  const [columnRows, indexRows] = await Promise.all([
    db.$queryRawUnsafe<TableInfoRow[]>(`PRAGMA table_info(${quoted})`),
    db.$queryRawUnsafe<IndexListRow[]>(`PRAGMA index_list(${quoted})`)
  ]);
  const columns: ColumnShape[] = columnRows.map((row) => ({
    name: row.name,
    type: row.type,
    notnull: Number(row.notnull),
    dfltValue: row.dflt_value,
    pk: Number(row.pk)
  }));
  const created = indexRows.filter((row) => row.origin === 'c');
  const indexes = await Promise.all(created.map((row) => readIndexShape(db, row)));
  return { columns, indexes };
}

/**
 * 現行 DB / 候補 DB 共通で使うスキーマ形状リーダー。
 *
 * `_prisma_migrations` は比較対象から除く: 開発 DB は `db push` で作るためこのテーブルが無く、
 * 本番は `migrate deploy` で作るため有る。運用手順の違いであってスキーマの違いではない。
 */
export async function readSchemaShape(db: PrismaClient): Promise<SchemaShape> {
  const tableRows = await db.$queryRawUnsafe<{ name: string }[]>(
    `SELECT name FROM sqlite_master
     WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '_prisma_migrations'
     ORDER BY name`
  );
  const entries = await Promise.all(
    tableRows.map(async ({ name }) => [name, await readTableShape(db, name)] as const)
  );
  return { tables: Object.fromEntries(entries) };
}

function columnKey(col: ColumnShape): string {
  return [col.name, col.type, col.notnull, col.dfltValue ?? '', col.pk].join('|');
}

/** テーブル1つぶんの列差分。名前+型+notnull+既定値+pk のいずれかが違えば「別物」として +/- で表す */
function diffColumns(table: string, current: ColumnShape[], candidate: ColumnShape[]): string[] {
  const currentKeys = new Set(current.map(columnKey));
  const candidateKeys = new Set(candidate.map(columnKey));
  const added = candidate
    .filter((c) => !currentKeys.has(columnKey(c)))
    .map((c) => c.name)
    .sort();
  const removed = current
    .filter((c) => !candidateKeys.has(columnKey(c)))
    .map((c) => c.name)
    .sort();
  if (added.length === 0 && removed.length === 0) return [];
  const parts = [...added.map((n) => `+${n}`), ...removed.map((n) => `-${n}`)];
  return [`${table} の列が違います: ${parts.join(' / ')}`];
}

function indexKey(index: IndexShape): string {
  return [index.unique ? 1 : 0, ...index.columns].join('|');
}

/** テーブル1つぶんの索引差分。名前が片方にしかない/両方にあるが形が違う、のどちらも「違います」で1行にする */
function diffIndexes(table: string, current: IndexShape[], candidate: IndexShape[]): string[] {
  const currentByName = new Map(current.map((i) => [i.name, i] as const));
  const candidateByName = new Map(candidate.map((i) => [i.name, i] as const));
  const names = new Set([...currentByName.keys(), ...candidateByName.keys()]);
  const diffs: string[] = [];
  for (const name of [...names].sort()) {
    const cur = currentByName.get(name);
    const cand = candidateByName.get(name);
    if (!cur || !cand || indexKey(cur) !== indexKey(cand)) {
      diffs.push(`${table} の索引 ${name} が違います`);
    }
  }
  return diffs;
}

/** 純粋関数。現行 DB と候補 DB のスキーマ形状の差を人向けの文で返す（空配列なら一致） */
export function diffSchemaShapes(current: SchemaShape, candidate: SchemaShape): string[] {
  const diffs: string[] = [];
  const currentNames = Object.keys(current.tables).sort();
  const candidateNames = Object.keys(candidate.tables).sort();

  for (const name of currentNames) {
    if (!(name in candidate.tables)) diffs.push(`テーブル ${name} がありません`);
  }
  for (const name of candidateNames) {
    if (!(name in current.tables)) diffs.push(`余分なテーブル ${name}`);
  }
  for (const name of currentNames) {
    const candidateTable = candidate.tables[name];
    if (!candidateTable) continue; // 欠落は上で報告済み
    const currentTable = current.tables[name];
    diffs.push(...diffColumns(name, currentTable.columns, candidateTable.columns));
    diffs.push(...diffIndexes(name, currentTable.indexes, candidateTable.indexes));
  }
  return diffs;
}

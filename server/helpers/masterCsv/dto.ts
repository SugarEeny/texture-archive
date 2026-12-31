/**
 * マスタ CSV のフロントと共有する型と定数。
 *
 * **このファイルは外部 import を持たない。** フロントは `src/types/masterCsv.ts` から
 * type-only で再 export するだけで済ませたいので、ここに Prisma や express の型を
 * 引き込むと境界を越えて漏れる（`src/types/dashboard.ts` と同じ取り決め）。
 */

/** CSV で往復できるマスタの種目。**増やすときはここに id を足す**（両側が型で追随を強制される） */
export const MASTER_CSV_KIND_IDS = ['tags', 'tag-categories'] as const;
export type MasterCsvKindId = (typeof MASTER_CSV_KIND_IDS)[number];

/**
 * 書き出しの用途。BOM と改行を独立の軸にしない。
 * 4 通りのうち BOM+LF / BOM なし+CRLF は誰のための組合せか説明できず、
 * 往復不変のテストを 4 通り回す羽目になるだけ。
 */
export const MASTER_CSV_EXPORT_PROFILES = ['excel', 'plain'] as const;
export type MasterCsvExportProfile = (typeof MASTER_CSV_EXPORT_PROFILES)[number];

/**
 * 列の役割。
 * - `key`   … 行の同一性を決める（id）。値として比較も警告もしない
 * - `writable` … 取り込みで反映する。差分の比較対象はこれだけ
 * - `readonly` … 表示専用。取り込みでは無視し、現在値と違えば警告する
 */
export type MasterCsvColumnRole = 'key' | 'writable' | 'readonly';

export interface MasterCsvColumn {
  key: string;
  role: MasterCsvColumnRole;
}

/** 1 行を列名→文字列に落としたもの。書き出し・差分の旧値・未変更判定がすべてこの形を通る */
export type CsvCells = Readonly<Record<string, string>>;

export interface MasterCsvRowError {
  /**
   * 物理行番号（ヘッダ = 1 行目）。表計算の行番号と一致させる。
   * **null は「ファイル全体」** — CSV に出てこない既存行どうしの衝突など、
   * 特定の行に帰せない指摘に使う（無理に行番号を付けると嘘になる）。
   */
  line: number | null;
  column: string | null;
  message: string;
}

/** ID で指しているレコードと、その名前 */
export interface MasterCsvRef {
  id: number;
  name: string;
}

export interface MasterCsvDiffField {
  column: string;
  before: string;
  after: string;
  /** 他のレコードを ID で指す列だけに付く。`before` / `after` の ID を名前つきにしたもの（表示用） */
  refs?: { before: MasterCsvRef[]; after: MasterCsvRef[] };
}

export interface MasterCsvDiffRow {
  line: number;
  id: number | null;
  /** 人が行を見分けるための表示名（タグなら title） */
  label: string;
  fields: MasterCsvDiffField[];
}

/** 登録済みのものと同じなので取り込まない、新規の行（id が空） */
export interface MasterCsvSkippedRow {
  line: number;
  /** CSV の行の名前 */
  label: string;
  /** `same` = 同じものが登録済み / `alias` = その名前が別名として登録済み */
  reason: 'same' | 'alias';
  existing: MasterCsvRef;
}

export interface MasterCsvSummary {
  created: number;
  updated: number;
  unchanged: number;
  /** CSV に出てこなかった既存件数。**削除されない**ことを画面で見せるために返す */
  untouched: number;
}

export interface MasterCsvPlanDto {
  summary: MasterCsvSummary;
  diffs: MasterCsvDiffRow[];
  /** 表示上限を超えて畳んだ差分の件数（silent cap を作らない） */
  diffTruncated: number;
  /** 列ごとの変更行数。1 列が大量に変わる＝文字化けや書式変質の検知に使う */
  changedColumnCounts: Record<string, number>;
  errors: MasterCsvRowError[];
  warnings: MasterCsvRowError[];
  /** 登録済みなので飛ばす新規の行。件数だけでなく全部返す（何が入らなかったのかを見せる） */
  skipped: MasterCsvSkippedRow[];
  ignoredColumns: string[];
  /** CSV が名指しした既存行（スキップの相手を含む）の指紋。取り込みは下見で得たこれを送り返す */
  baseline: string;
  /** 取り込みで作ったバックアップのファイル名（下見では null） */
  backupFile: string | null;
}

export const MASTER_CSV_LIMITS = {
  /** express.raw の limit。超過は 413 */
  maxBodyBytes: '4mb',
  /** 1 回の取り込みで作れる新規行 */
  maxNewRows: 1000,
  /** 行数の絶対上限。実際の上限は min(これ, 既存件数 + maxNewRows) で毎回導出する */
  hardMaxRows: 20000,
  /** 差分表示の上限（超えた分は diffTruncated で件数だけ返す） */
  maxDiffRows: 200,
  maxTitleLength: 200,
  maxAliasLength: 100,
  /** 衣装のタグは `キャラ(衣装)` を対象のキャラの分だけ別名に持つので、数百になる */
  maxAliasesPerRow: 500,
  maxParentsPerRow: 50
} as const;

/** 複数値セルの区切り。値に現れにくく、Excel が数式と誤解しない文字を選ぶ */
export const MASTER_CSV_LIST_SEPARATOR = '|';

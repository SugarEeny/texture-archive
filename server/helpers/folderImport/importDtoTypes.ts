import type { ImportUnitKind } from './groupImportUnits';
import type { ImportMatchKind } from './matchImportUnits';
import type { PageRange } from './pageRanges';
import type { SameContentsMode } from './sameContents';

/** フォルダからの取り込みの API が返す形。フロントは `src/types/folderImport.ts` から読む（写さない） */

/** 走査・照合・取り込み・元ファイルの削除で共通（同時に 1 つしか走らせない） */
export const FOLDER_IMPORT_TASK_ID = 'folder-import';
/** タスクの種類ごとの表示名。画面はこれで、いま走っているのがどれかを見分ける */
export const FOLDER_IMPORT_TASK_LABELS = {
  scan: 'フォルダのスキャン',
  rematch: '採録との照合',
  import: 'フォルダからの取り込み',
  sourceDelete: '取り込み済みの元ファイルの削除'
} as const;

export type FolderImportRoute = 'purchase' | 'subscription' | 'social_media';
export type FolderImportDecision = 'none' | 'target' | 'new' | 'skip';
export type FolderImportItemState = 'idle' | 'queued' | 'running' | 'done' | 'failed';
export type { ImportMatchKind, ImportUnitKind };
/**
 * 1 作品にまとめた件の役割。
 * main = 本体 / page = 続きのページ / variant = バリアント /
 * same = 中身が同じなので取り込まない / excluded = 人が外した
 */
export type FolderImportWorkRole = 'main' | 'page' | 'variant' | 'same' | 'excluded';

/** 走査の設定 */
export interface FolderImportSettings {
  /** 移行元からの相対パス。移行元そのものは '' */
  rootPath: string;
  contentTypeId: string;
  route: FolderImportRoute;
  /** 外部 ID の照合に使うプラットフォーム。null なら題名だけで照合する */
  platformId: number | null;
  unit: ImportUnitKind;
  /** 採録からレーティングが決まらない作品に入れる値 */
  fallbackRatingId: string | null;
  /** 同じ中身のファイルの見分け方 */
  compareMode: SameContentsMode;
}

export interface FolderImportScanDto extends FolderImportSettings {
  id: number;
  status: 'scanning' | 'matching' | 'ready' | 'failed';
  errorMessage: string | null;
  fileCount: number;
  totalBytes: number;
  ignoredFileCount: number;
  looseFileCount: number;
  scannedAt: string | null;
  matchedAt: string | null;
  itemCount: number;
  /** 取り込みの対象になっている件数（まだ取り込んでいないもの） */
  selectedCount: number;
  doneCount: number;
}

export interface FolderImportStatusDto {
  root: { available: true; writable: boolean } | { available: false; reason: string };
  scans: FolderImportScanDto[];
}

export interface FolderImportFolderDto {
  name: string;
  /** 移行元からの相対パス */
  relPath: string;
}

/** 新規登録する作品の持ち主。id が null なら、その名前で新しく作る（同名があれば寄せる） */
export type FolderImportNewOwner =
  { kind: 'unknown' } | { kind: 'publisher' | 'author'; id: number | null; name: string };

export interface FolderImportRegisterNewInput {
  selection: { ids: number[] } | { kind: 'waiting' | 'none'; q?: string; scanId?: number };
  /** 選んだときの、区分ごとの件数。区分まるごとなら、まだ決めていない件数（counts.undecided） */
  expected: Partial<Record<'waiting' | 'none' | 'similar' | 'title', number>>;
  owner: FolderImportNewOwner;
  titles: { id: number; title: string }[];
}

/** 照合の相手（採録か作品）の表示用 */
export interface FolderImportTargetDto {
  contentId: number | null;
  collectedId: number | null;
  /** 消えていて引けなければ null */
  title: string | null;
  ownerName: string | null;
  externalId: string | null;
  thumbnailUrl: string | null;
}

/** 採録待ちの件が、採録を集める以外の方法で直せるときの、理由と次にすること */
export interface FolderImportWaitingHint {
  message: string;
  action: string;
}

/** 1 作品にまとめた件の 1 つ。元の場所ごとに 1 つある */
export interface FolderImportWorkMemberDto {
  id: number;
  sourcePath: string;
  name: string;
  fileCount: number;
  totalBytes: number;
  role: FolderImportWorkRole;
  variantLabel: string | null;
  /** 本体や続きのページにして、ほかの場所のものとつなげるか（書庫・PDF・動画はつなげない） */
  canBePage: boolean;
  /** 入っているページの番号。番号で並んでいなければ null */
  pageRanges: PageRange[] | null;
  /** 中身が完全に同じ、ほかの件の場所 */
  sameAsPath: string | null;
  state: FolderImportItemState;
  errorMessage: string | null;
}

/** 構成の保存。いまの構成の全部の件を渡す */
export interface FolderImportArrangementInput {
  members: { id: number; role: Exclude<FolderImportWorkRole, 'same'>; label?: string }[];
  /** 取り込む相手も選び直したとき */
  target?: { contentId: number | null; collectedId: number | null };
}

export interface FolderImportItemDto {
  id: number;
  scanId: number;
  sourcePath: string;
  /** 一覧に出す名前（フォルダ名・ファイル名・ID） */
  name: string;
  fileCount: number;
  totalBytes: number;
  parsedTitle: string | null;
  externalId: string | null;
  matchKind: ImportMatchKind;
  reviewReason: string | null;
  /** 採録待ちでない件と、本当に採録が無いだけの件は null */
  waitingHint: FolderImportWaitingHint | null;
  target: FolderImportTargetDto | null;
  candidates: FolderImportTargetDto[];
  decision: FolderImportDecision;
  decidedByUser: boolean;
  newTitle: string | null;
  state: FolderImportItemState;
  errorMessage: string | null;
  contentId: number | null;
  /** 複数の場所を 1 作品にまとめたときの構成（先頭が本体）。1 か所だけなら空 */
  work: FolderImportWorkMemberDto[];
}

/** 一覧の並び順。path = フォルダ順 / target = 同じ作品に当たったものを隣に並べる */
export type FolderImportSort = 'path' | 'target';

/** 一覧の絞り込み。`registered` には、この機能で取り込み済みのものも入る */
export type FolderImportFilterKind = ImportMatchKind | 'all';

export interface FolderImportCountsDto {
  byKind: Record<FolderImportFilterKind, number>;
  /** 取り込みの対象になっている件数 */
  selected: number;
  /** まだ何も決めていない件数。まとめて新規登録へ回せるのはこの分だけ */
  undecided: Record<'waiting' | 'none', number>;
  /** まだ確定していない、バリアントの案の数 */
  proposals: Record<'id' | 'title', number>;
}

export interface FolderImportListDto extends FolderImportCountsDto {
  items: FolderImportItemDto[];
  total: number;
  page: number;
  pageSize: number;
}

/** 始める前の確認 */
export interface FolderImportPreviewDto {
  /** 決まり方ごとの内訳（decision は 'target' か 'new'） */
  groups: {
    decision: FolderImportDecision;
    matchKind: ImportMatchKind;
    count: number;
    bytes: number;
  }[];
  /** 作品の数。バリアントは含まない */
  total: number;
  /** 本体に続けて取り込むバリアントの数 */
  variantCount: number;
  /** 続きのページとバリアントも含む */
  bytes: number;
  /** 書庫に作り直すため、同じプールでも実際に使う容量 */
  rebuiltBytes: number;
  /** 保存先の空き。分からなければ null */
  freeBytes: number | null;
  /** 新しく作られるサークルと作者の数（名前だけで数えた目安） */
  newOwnerCount: number;
  /** 持ち主が「不明」になる作品の数 */
  unknownOwnerCount: number;
  /** 移行元に書き込めるか */
  sourceWritable: boolean;
}

export interface FolderImportRunDto {
  id: number;
  status: 'running' | 'interrupted' | 'canceled' | 'stopped' | 'finished';
  errorMessage: string | null;
  backupName: string | null;
  startedAt: string;
  finishedAt: string | null;
  done: number;
  failed: number;
  /** まだ取り込んでいない件数。0 でなければ再開できる */
  remaining: number;
  doneBytes: number;
}

export interface FolderImportRunFailure {
  id: number;
  sourcePath: string;
  unitKey: string;
  message: string;
}

/** 1 件の詳細。一覧に要らない、ディスクを読んで分かるもの */
export interface FolderImportItemDetailDto {
  item: FolderImportItemDto;
  /** ページの順。多いときは先頭だけ（全体の数は item.fileCount） */
  files: { name: string; size: number }[];
  /** 走査の後にファイルが変わっていないか */
  unchanged: boolean;
  /** `/items/:id/samples/:index` で見せられる画像の数 */
  sampleCount: number;
}

/** 採録しに行くための ID の一覧。URL は採録の形から作れたときだけ */
export interface FolderImportWaitingId {
  externalId: string;
  url: string | null;
}

/** 走査の前に出す「ファイル名の読み方の見本」 */
export interface FolderImportSampleRow {
  name: string;
  externalId: string | null;
  page: number | null;
  /** まとまりの名前と、見本の中での枚数 */
  unitName: string;
  unitFileCount: number;
  blocked: string | null;
}

/** 元ファイルの片付けの画面に出す、スキャンしたフォルダ 1 つぶん */
/**
 * 元ファイルを消す前の、保存先との比べ方。
 * full = 中身を全部読む / size = 数と大きさだけ（「同じ中身」として取り込まなかった件は中身も読む）/
 * size-all = どの件も数と大きさだけ
 */
export const SOURCE_COMPARE_MODES = ['full', 'size', 'size-all'] as const;
export type SourceCompareMode = (typeof SOURCE_COMPARE_MODES)[number];

export interface SourceCleanupScanDto {
  scanId: number;
  rootPath: string;
  /** 取り込み済みで、元ファイルがまだある件（本体・バリアント・同じ中身のもの） */
  count: number;
  bytes: number;
  /** そのうち、前に確かめて消さなかった件 */
  keptCount: number;
  deletedCount: number;
  /** まだ取り込んでいない件。元ファイルは消さない */
  notImportedCount: number;
}

export interface SourceCleanupDto {
  /** 移行元がつながっているか */
  available: boolean;
  /** 消せない理由。read-only のときは始められない */
  writeProblem: 'read-only' | 'no-permission' | null;
  scans: SourceCleanupScanDto[];
}

/** 確かめて、元ファイルを消さなかった件 */
export interface KeptSourceDto {
  id: number;
  scanId: number;
  sourcePath: string;
  unitKey: string;
  title: string | null;
  contentId: number | null;
  reason: string;
}

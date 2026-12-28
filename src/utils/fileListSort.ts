import { includesMatch } from './kanaMatch';

export type FileSortKey = 'index' | 'name' | 'size' | 'length';
export type FileSortDir = 'asc' | 'desc';

export interface FileSortState {
  key: FileSortKey;
  dir: FileSortDir;
}

/** 並べ替えの既定。ファイルは番号順に意味がある（第1巻→第2巻）ので昇順から始める */
export const DEFAULT_FILE_SORT: FileSortState = { key: 'index', dir: 'asc' };

export const FILE_SORT_OPTIONS: { key: FileSortKey; label: string }[] = [
  { key: 'index', label: '番号' },
  { key: 'name', label: '名前' },
  { key: 'size', label: 'サイズ' },
  { key: 'length', label: '長さ' }
];

/** 並べ替えに使う最小の形。ContentDetailFile / ZipEntry のどちらも満たす */
export interface FileListItem {
  fileIndex: number;
  fileName: string | null;
  originalName?: string | null;
  fileSize?: number | null;
  length?: number | null;
}

/**
 * 名前の比較。`localeCompare(undefined, { numeric: true })` で vol2 が vol10 より前に来る。
 * サーバの `server/helpers/archiveEntries.ts` が中身を並べるときと同じ規則。
 */
function compareName(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true });
}

/**
 * null は**向きに関わらず常に末尾**（未設定が 0 として先頭に来ると「サイズ順」の意味が壊れる）。
 * そのため sign はここで掛ける。外側でまとめて掛けると降順のときに null が先頭へ回ってしまう。
 */
function compareNullableNumber(
  a: number | null | undefined,
  b: number | null | undefined,
  sign: number
): number {
  const av = a ?? null;
  const bv = b ?? null;
  if (av === null && bv === null) return 0;
  if (av === null) return 1;
  if (bv === null) return -1;
  return sign * (av - bv);
}

/**
 * ファイル一覧の絞り込みと並べ替え（docs/design_system.md §7.7-4）。
 *
 * **入力を破壊しない。** 呼び出し側は props の配列をそのまま渡すので、
 * その場で並べ替えると React の再描画に依存した見えない副作用になる。
 *
 * `labelOf` を受けるのは、表示名がファイル名ではなく曲名・元の名前だから
 * （`utils/audioTrackLabel.ts` の `audioTrackTitle` / `utils/fileDisplayName.ts`）。「名前」順の並べ替えも同じ文字で行う。**見えている文字で絞り込めないと使えない。**
 */
export function applyFileListView<T extends FileListItem>(
  files: readonly T[],
  opts: { query: string; sort: FileSortState; labelOf: (file: T) => string }
): T[] {
  const q = opts.query.trim();
  const filtered = q ? files.filter((f) => includesMatch(opts.labelOf(f), q)) : [...files];

  const sign = opts.sort.dir === 'asc' ? 1 : -1;
  return filtered.sort((a, b) => {
    switch (opts.sort.key) {
      case 'name':
        return sign * compareName(opts.labelOf(a), opts.labelOf(b));
      case 'size':
        return compareNullableNumber(a.fileSize, b.fileSize, sign);
      case 'length':
        return compareNullableNumber(a.length, b.length, sign);
      case 'index':
      default:
        return sign * (a.fileIndex - b.fileIndex);
    }
  });
}

/** 同じ軸を押したら向きを反転、違う軸なら昇順から始める */
export function toggleFileSort(current: FileSortState, key: FileSortKey): FileSortState {
  if (current.key !== key) return { key, dir: 'asc' };
  return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
}

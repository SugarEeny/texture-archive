import { HttpError } from './HttpError';

/**
 * zip / cbz を展開する処理の上限値を 1 か所にまとめる。
 * 値を変えるときはここだけ直す（テストは定数を参照するので追従する）。
 */

/** 登録時に受け付けるアーカイブ 1 本あたりのエントリ数（ディレクトリ含む）の上限 */
export const MAX_ARCHIVE_ENTRY_COUNT = 50_000;

/** 登録時に受け付ける展開率（展開後の合計 ÷ ファイルの大きさ）の上限 */
export const MAX_ARCHIVE_EXPANSION_RATIO = 100;

/** エントリ 1 つをメモリに読むときの宣言サイズ（uncompressedSize）の上限 */
export const MAX_ENTRY_READ_BYTES = 512 * 1024 * 1024;

/**
 * cbz 内の ComicInfo.xml を読むときの宣言サイズの上限。
 * 文字列としてメモリに載せるので MAX_ENTRY_READ_BYTES より桁違いに小さくする（実物は数 KB）
 */
export const MAX_COMIC_INFO_BYTES = 1024 * 1024;

export type ArchiveStats = {
  entryCount: number;
  totalUncompressedSize: number;
  fileSize: number;
};

/** 登録時の検査。上限を超えていれば日本語のエラー文を、問題なければ null を返す */
export function checkArchiveLimits(stats: ArchiveStats, archiveName: string): string | null {
  if (stats.entryCount > MAX_ARCHIVE_ENTRY_COUNT) {
    return `アーカイブのエントリ数が多すぎます（上限 ${MAX_ARCHIVE_ENTRY_COUNT.toLocaleString('ja-JP')} 件・${stats.entryCount.toLocaleString('ja-JP')} 件検出）: ${archiveName}`;
  }
  // fileSize 0 は空ファイル。展開率は定義できないので空判定側に任せる
  if (
    stats.fileSize > 0 &&
    stats.totalUncompressedSize / stats.fileSize > MAX_ARCHIVE_EXPANSION_RATIO
  ) {
    return `アーカイブの展開後サイズがファイルの大きさに対して大きすぎます（上限 ${MAX_ARCHIVE_EXPANSION_RATIO} 倍）: ${archiveName}`;
  }
  return null;
}

/** 宣言サイズが大きすぎて読めないエントリ。HttpError なので API 経由なら 413 で返る */
export class ArchiveEntryTooLargeError extends HttpError {
  constructor(
    public readonly entryName: string,
    public readonly size: number
  ) {
    super(413, `アーカイブ内のエントリが大きすぎて読み込めません: ${entryName}（${size} バイト）`);
    this.name = 'ArchiveEntryTooLargeError';
  }
}

/** getData の前に呼ぶ。宣言サイズが上限を超えていれば投げる */
export function assertEntryReadable(entry: { filename: string; uncompressedSize: number }): void {
  if (entry.uncompressedSize > MAX_ENTRY_READ_BYTES) {
    throw new ArchiveEntryTooLargeError(entry.filename, entry.uncompressedSize);
  }
}

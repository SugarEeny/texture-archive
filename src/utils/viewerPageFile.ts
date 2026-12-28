/**
 * 責務: ビューアーの「ページ番号」から、それを裏付けるファイル（ダウンロード対象）を求める純関数群。
 *       ダウンロード URL の組み立てと、ファイル情報の表記（幅×高さ・サイズ）もここに持つ
 * 利用元: psd プレースホルダー（読み込み前のカード）・ViewerPageError（「元のファイルをダウンロード」）
 * 依存: services/api の buildContentDownloadUrl / buildArchiveEntryDownloadUrl（型のみでなく実体を使う）、
 *       utils/fileUtils の formatSize
 * 注意: ページ番号→ファイルの対応は server/helpers/viewerPaging.ts の resolvePageLocation と同じ
 *       （fileIndex 順の n 番目のファイル = n ページ目、先頭ファイルが .pdf なら PDF コンテナ）。
 *       並び替え・pdf コンテナ判定・n 番目の取得は viewerPageMapping.ts に寄せてある
 *       （psdLayerTree.ts の findPsdPageNumbers と対応を共有）。
 *       image 以外（manga/cg）は cbz 1 ファイルに全ページが入るので、page 番号はファイル選択に
 *       使わない（エントリ名が分かるときだけダウンロード URL に反映する）
 */
import { buildArchiveEntryDownloadUrl, buildContentDownloadUrl } from '../services/api';
import { formatSize } from './fileUtils';
import { isPdfBackedFiles, nthFileByIndex } from './viewerPageMapping';
import type { ContentDetailFile } from '../types/contentDetail';

export type ViewerPageFileKind = 'image' | 'cbz' | 'pdf';

export type ViewerPageCandidateFile = Pick<
  ContentDetailFile,
  'fileIndex' | 'fileName' | 'fileSize' | 'archiveEntries'
>;

export interface ViewerPageFile {
  kind: ViewerPageFileKind;
  fileIndex: number;
  fileName: string | null;
  fileSize: number | null;
  /**
   * cbz 内のエントリ名。`files[0].archiveEntries` にページ順で入っている場合だけ分かる
   * （ビューアー用の `ContentDetail.files` には通常乗らないので大抵は null。
   * その場合はダウンロードが cbz ファイル全体にフォールバックする）
   */
  entryName: string | null;
}

/** cbz の archiveEntries が（ページ順で）分かる場合だけエントリ名を返す。無ければ null */
function resolveArchiveEntryName(container: ViewerPageCandidateFile, page: number): string | null {
  return container.archiveEntries?.[page - 1]?.name ?? null;
}

/**
 * files（fileIndex 順に並んでいなくてよい）と作品形式・ページ番号から、
 * そのページを裏付けるファイルを求める。
 * - 先頭ファイル（fileIndex 最小）が .pdf なら PDF コンテナ（1 ファイルに全ページ）
 * - 作品形式が 'image' なら fileIndex 順の n 番目のファイルが n ページ目
 * - それ以外（manga/cg）は cbz 1 ファイルに全ページ。エントリ名は archiveEntries から分かる時のみ
 *
 * 失敗時の扱い: 投げない。files が空、または image 作品で page がファイル数を超える場合は null
 */
export function resolvePageFile(
  files: readonly ViewerPageCandidateFile[],
  contentTypeId: string,
  page: number
): ViewerPageFile | null {
  if (files.length === 0) return null;

  if (isPdfBackedFiles(files)) {
    const first = nthFileByIndex(files, 1)!;
    return {
      kind: 'pdf',
      fileIndex: first.fileIndex,
      fileName: first.fileName,
      fileSize: first.fileSize,
      entryName: null
    };
  }

  if (contentTypeId === 'image') {
    const file = nthFileByIndex(files, page);
    if (!file) return null;
    return {
      kind: 'image',
      fileIndex: file.fileIndex,
      fileName: file.fileName,
      fileSize: file.fileSize,
      entryName: null
    };
  }

  // manga / cg（cbz）: 単一ファイルに全ページが入る
  const first = nthFileByIndex(files, 1)!;
  return {
    kind: 'cbz',
    fileIndex: first.fileIndex,
    fileName: first.fileName,
    fileSize: first.fileSize,
    entryName: resolveArchiveEntryName(first, page)
  };
}

/**
 * ページのダウンロード URL。cbz でエントリ名が分かる時だけエントリ単体（zip 内の1ファイル）を、
 * それ以外（image / pdf / エントリ名不明の cbz）はファイル全体を対象にする。
 *
 * 失敗時の扱い: 投げない
 */
export function buildPageDownloadUrl(contentId: number, file: ViewerPageFile): string {
  if (file.kind === 'cbz' && file.entryName) {
    return buildArchiveEntryDownloadUrl(contentId, file.fileIndex, file.entryName);
  }
  return buildContentDownloadUrl(contentId, `${contentId}:${file.fileIndex}`);
}

/**
 * プレースホルダー / エラーカードの表記「W × H · サイズ」（PageAttributePreviewHeader と同じ
 * `・` 区切り。サイズは formatSize、「115.0 MB」表記）。どちらか一方だけならそれだけを返す。
 * 両方無ければ null
 *
 * 失敗時の扱い: 投げない
 */
export function formatPageFileMeta(
  width: number | null,
  height: number | null,
  fileSize: number | null
): string | null {
  const dims = width != null && height != null ? `${width} × ${height}` : null;
  const size = fileSize != null ? formatSize(fileSize) : null;
  if (dims && size) return `${dims} · ${size}`;
  return dims ?? size;
}

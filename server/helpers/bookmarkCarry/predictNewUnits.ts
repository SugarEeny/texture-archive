import path from 'path';
import { isImageContentType } from '../finalizeValidation';
import { shouldAutoArchive } from '../finalizeUtils';
import { isPageImageFileName } from '../renderedImage/renderedImageKinds';
import { buildRebuildLayout, type KeepEntry } from '../slotRebuild';
import { isImageFileName } from '../storage/cbzArchiver';
import { keptMapOf, type CarryInput, type CarryUnit } from './planBookmarkCarry';
import type { BookmarkCarrySnapshot } from './snapshotBookmarkCarry';

export interface PredictInput {
  contentTypeId: string | null;
  /** 通常経路（keep なし）はメイン作品だけが付け替える */
  keep: KeepEntry[] | null;
  /** 上げ直すファイルの名前（staging に置かれる名前） */
  newFileNames: readonly string[];
  snapshot: Pick<BookmarkCarrySnapshot, 'files' | 'images'>;
}

export interface PredictedUnits {
  mode: CarryInput['mode'];
  newUnits: CarryUnit[];
  newFileCount: number;
  keptMap?: Map<string, string>;
}

const unit = (
  filePath: string | null,
  fileName: string | null,
  fileIndex: number,
  page: number | null = null
): CarryUnit => ({ filePath, fileName, fileIndex, page });

/** 名前の重複を 1 つにして順に単位へ（ディレクトリの 1 ファイル = 1 単位） */
function fileUnits(names: readonly string[]): CarryUnit[] {
  return [...new Set(names)].map((n, i) => unit(n, null, i));
}

/** keep 経路（rebuildContentInPlace）: layout がそのまま新しい並びになる */
function predictKeep(input: PredictInput, keep: KeepEntry[]): PredictedUnits {
  const { contentTypeId, snapshot, newFileNames } = input;
  const oldFiles = snapshot.files;
  const archive = shouldAutoArchive(contentTypeId ?? undefined) && oldFiles.length > 0;
  const cbzName = oldFiles.find((f) => f.fileName?.endsWith('.cbz'))?.fileName ?? 'content.cbz';
  const layout = archive
    ? buildRebuildLayout(oldFiles, keep, [...newFileNames], 'archive', cbzName)
    : buildRebuildLayout(oldFiles, keep, [...newFileNames], 'files', null);
  const isPdf = layout.some((p) => p.newFilePath.toLowerCase().endsWith('.pdf'));
  const mode: CarryInput['mode'] =
    isImageContentType(contentTypeId ?? undefined) && !isPdf ? 'page' : 'file';
  const keptMap = keptMapOf(mode, layout);
  if (mode === 'page') {
    const newUnits = layout.map((p) =>
      unit(p.newFilePath, p.newFileName, p.fileIndex, p.pageNumber)
    );
    return {
      mode,
      newUnits,
      newFileCount: new Set(layout.map((p) => p.newFilePath)).size,
      keptMap
    };
  }
  const newUnits = fileUnits(layout.map((p) => p.newFilePath));
  return { mode, newUnits, newFileCount: newUnits.length, keptMap };
}

/**
 * 通常経路（processMainSlot）: 古いファイルは消えず、同じ名前だけ上書きされる。
 * 漫画・CG で画像だけ上げると content.cbz が新しいエントリ名で作り直される
 */
function predictNormal(input: PredictInput): PredictedUnits {
  const { contentTypeId, snapshot, newFileNames } = input;
  const type = contentTypeId ?? undefined;
  const isPdf = newFileNames.length === 1 && newFileNames[0].toLowerCase().endsWith('.pdf');
  const allImages =
    shouldAutoArchive(type) && newFileNames.length > 0 && newFileNames.every(isImageFileName);
  const fileNames = [
    ...snapshot.files.flatMap((f) => (f.fileName ? [f.fileName] : [])),
    ...newFileNames
  ];
  const asFiles = (): PredictedUnits => {
    const newUnits = fileUnits(fileNames);
    return { mode: 'file', newUnits, newFileCount: newUnits.length };
  };
  if (isPdf) return asFiles();
  if (allImages) {
    const entries = [...newFileNames].sort((a, b) => a.localeCompare(b, 'ja'));
    const newUnits = entries.map((n, i) => unit('content.cbz', n, 0, i + 1));
    return { mode: 'page', newUnits, newFileCount: new Set(fileNames).size };
  }
  if (!isImageContentType(type)) return asFiles();
  // 画像を個別に置く作品: ディレクトリ直下の画像だけがページ（同名は新しい方で上書き）
  const overwritten = new Set(newFileNames);
  const loose = [
    ...snapshot.images
      .filter((i) => i.fileName === null && i.filePath !== null && !overwritten.has(i.filePath))
      .map((i) => i.filePath as string),
    ...newFileNames
  ].filter((n) => isPageImageFileName(path.basename(n)));
  const newUnits = [...new Set(loose)]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((n, i) => unit(n, null, i, i + 1));
  return { mode: 'page', newUnits, newFileCount: new Set(fileNames).size };
}

/**
 * 確定の前に、上げ直した後の単位（ページ / ファイル）の並びを予測する純粋関数。
 * 実際の finalize が carryBookmarksAfterReupload へ渡す新しい単位と同じ名前になることが目的
 * （ハッシュは新しい画像からは読めないので持たない）
 */
export function predictNewUnits(input: PredictInput): PredictedUnits {
  return input.keep !== null ? predictKeep(input, input.keep) : predictNormal(input);
}

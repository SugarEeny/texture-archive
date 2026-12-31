import path from 'path';
import { isArchiveFile } from '../archiveEntries';
import { isImageContentType, validateFileExtensions } from '../finalizeValidation';
import { isImageFileName } from '../storage';
import { isRenderedImageFileName } from '../renderedImage/renderedImageKinds';

/** OS や NAS が勝手に作るもの。作品のファイルとして数えない */
const IGNORED_NAMES = new Set(['thumbs.db', 'desktop.ini', '@eadir', '__macosx', '#recycle']);

/** 走査の対象にしないか（`/` 区切りの相対パス。途中のフォルダ名も見る） */
export function isIgnoredImportPath(relPath: string): boolean {
  return relPath
    .split('/')
    .some((part) => part.startsWith('.') || IGNORED_NAMES.has(part.toLowerCase()));
}

function unsupportedMessage(names: string[]): string {
  const rest = names.length > 3 ? ` ほか ${names.length - 3} 件` : '';
  return `この作品形式に入れられないファイルがあります: ${names.slice(0, 3).join('、')}${rest}`;
}

function findImageBlockReason(names: string[], contentTypeId: string): string | null {
  const isAllowed = (name: string) =>
    isImageFileName(name) ||
    isArchiveFile(name) ||
    name.toLowerCase().endsWith('.pdf') ||
    // psd / clip は cbz に入れられないので、画像（image）だけで受ける
    (contentTypeId === 'image' && isRenderedImageFileName(name));
  const unsupported = names.filter((name) => !isAllowed(name));
  if (unsupported.length > 0) return unsupportedMessage(unsupported);
  if (names.length > 1 && names.some((name) => name.toLowerCase().endsWith('.pdf'))) {
    return 'PDF は 1 つだけのときに取り込めます（ほかのファイルと一緒にはできません）';
  }
  if (names.length > 1 && names.some(isArchiveFile)) {
    return '書庫（zip / cbz）は 1 つだけのときに取り込めます（ほかのファイルと一緒にはできません）';
  }
  return null;
}

/**
 * 名前だけで分かる「取り込めない」理由。無ければ null。
 *
 * 中身（書庫の中の画像以外のファイルなど）は、コピーした後に確定処理と同じ検査
 * （`validateSlotFiles`）が見る。数万件を走査で開くと遅いので、ここでは開かない。
 */
export function findImportBlockReason(names: string[], contentTypeId: string): string | null {
  // UTF-8 でない名前は、読んだ時点で置き換え文字になり、元のファイルを開けない
  if (names.some((name) => name.includes('\uFFFD'))) {
    return '文字コードが違うため読めない名前のファイルがあります';
  }
  if (new Set(names.map((name) => name.normalize('NFC'))).size < names.length) {
    return '文字の表し方だけが違う、同じ名前のファイルがあります';
  }
  if (isImageContentType(contentTypeId)) return findImageBlockReason(names, contentTypeId);
  if (validateFileExtensions(names, contentTypeId) !== null) {
    return unsupportedMessage(
      names.filter((name) => validateFileExtensions([name], contentTypeId) !== null)
    );
  }
  // 書庫を複数持てるのは「その他ファイル」だけ（validateSlotFiles と同じ規則）
  if (contentTypeId !== 'files' && names.filter(isArchiveFile).length > 1) {
    return '書庫（zip）は 1 つだけのときに取り込めます';
  }
  return null;
}

/** 別の場所のファイルとつないで 1 作品のページにできるか。書庫・PDF・動画は 1 つで完結している */
export function canJoinAsPages(names: readonly string[], contentTypeId: string): boolean {
  return (
    isImageContentType(contentTypeId) &&
    names.every((name) => isImageFileName(name) || isRenderedImageFileName(name))
  );
}

/**
 * ほかのファイルと一緒には取り込めず、1 つで 1 作品にするしかないファイル。
 * 規則は `findImportBlockReason` と同じ（漫画・画像の書庫と PDF / その他ファイル以外の複数の書庫）。
 */
export function findStandaloneFiles(names: readonly string[], contentTypeId: string): Set<string> {
  if (names.length < 2 || contentTypeId === 'files') return new Set();
  const archives = names.filter(isArchiveFile);
  if (isImageContentType(contentTypeId)) {
    return new Set([...archives, ...names.filter((name) => name.toLowerCase().endsWith('.pdf'))]);
  }
  return new Set(archives.length > 1 ? archives : []);
}

/** 拡張子を外した名前。`夜空.vol.2.cbz` → `夜空.vol.2` */
export function importFileStem(relPath: string): string {
  return path.posix.parse(relPath).name;
}

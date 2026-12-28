// サーバー描画が必要な画像ファイル（psd / clip）の拡張子表と、それに基づく述語。
// ここは拡張子の文字列だけを扱う純粋なヘルパで、ag-psd / sharp / better-sqlite3 など
// 実際の描画処理は import しない（描画は renderImageFile.ts、キャッシュは
// renderedImageStore.ts が担う）。
import { isImageFileName } from '../storage/cbzArchiver';
import { RENDERED_IMAGE_EXTENSIONS } from './renderedImageExtensions';

export { RENDERED_IMAGE_EXTENSIONS, type RenderedImageExt } from './renderedImageExtensions';

function extOf(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? '';
}

/**
 * サーバー描画が必要な画像ファイルか（psd / clip）。
 * `isImageFileName`（sharp で直接読める画像 = cbz へ入れてよい画像）とは排他で、
 * こちらは cbz へ入れない（finalizeValidation で拒否する想定・手順6）。
 */
export function isRenderedImageFileName(name: string): boolean {
  return (RENDERED_IMAGE_EXTENSIONS as readonly string[]).includes(extOf(name));
}

/**
 * 作品形式 image で「1ファイル=1ページ」と数えてよいか。
 * sharp で直接読める画像（`isImageFileName`）∪ サーバー描画が要る画像（psd/clip）
 */
export function isPageImageFileName(name: string): boolean {
  return isImageFileName(name) || isRenderedImageFileName(name);
}

/** 描画マスタの置き場（`<作品ディレクトリ>/.meta/rendered/`）の `.meta` 直下の名前 */
export const RENDERED_DIR_NAME = 'rendered';

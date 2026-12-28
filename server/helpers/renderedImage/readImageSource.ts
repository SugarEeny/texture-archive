// sharp（あるいはそのまま HTTP 配信）に渡せる画像バイト列を、ファイル種別に応じて用意する。
// jpg/png など sharp で直接読める画像はファイルそのもの、psd/clip は
// renderedImageStore.ts が管理する描画マスタ（webp/png）を返す。
import fs from 'fs/promises';
import path from 'path';
import type { PageLocation } from '../viewerPaging';
import { isRenderedImageFileName } from './renderedImageKinds';
import { getRenderedImageMaster } from './renderedImageStore';
import type { RenderedImageFormat } from './renderImageFile';

export interface ImageSource {
  buffer: Buffer;
  mimeType: string;
  /** 描画マスタ（psd/clip）の場合のみ、実際に返した画像の px 寸法 */
  width?: number;
  height?: number;
}

/** ページ画像の拡張子（ドット付き・小文字）→ MIME。page.ts のストリーミング配信もこれを使う */
export const PAGE_IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp'
};

const MIME_BY_FORMAT: Record<RenderedImageFormat, string> = {
  webp: 'image/webp',
  png: 'image/png'
};

/**
 * sharp に渡せる（あるいはそのまま配信できる）画像バイト列を返す。
 * psd/clip（`isRenderedImageFileName`）は描画マスタ経由、それ以外はファイルをそのまま読む。
 */
export async function readImageFileForSharp(absPath: string): Promise<ImageSource> {
  const fileName = path.basename(absPath);
  if (isRenderedImageFileName(fileName)) {
    const master = await getRenderedImageMaster(absPath);
    const buffer = await fs.readFile(master.absPath);
    return {
      buffer,
      mimeType: MIME_BY_FORMAT[master.format],
      width: master.width,
      height: master.height
    };
  }
  const buffer = await fs.readFile(absPath);
  const ext = path.extname(absPath).toLowerCase();
  return { buffer, mimeType: PAGE_IMAGE_MIME_BY_EXT[ext] ?? 'application/octet-stream' };
}

/**
 * ビューアのページ配信用。対象は「image 作品の単体ファイル」のページ
 * （`resolvePageLocation` が返す `entryIndex === null` の場合）だけ。
 *
 * manga/cg（cbz）・PDF は `entryIndex` が設定され、`readCbzPage` / `renderPdfPage`
 * （手順8で page.ts に残る）が扱う。cbz には psd/clip を入れない設計（手順6で拒否）なので、
 * このヘルパは「単体ファイルの絶対パスを直接読む」以外の経路を持たない。
 * 誤って cbz/PDF の location を渡した場合は、対応する拡張子を持たないファイルとして
 * 曖昧に失敗するより、ここで明確に例外にする
 */
export async function readPageImage(location: PageLocation): Promise<ImageSource> {
  if (location.entryIndex !== null) {
    throw new Error(
      'readPageImage は image 作品の単体ファイルページ（entryIndex === null）専用です'
    );
  }
  return readImageFileForSharp(location.absolutePath);
}

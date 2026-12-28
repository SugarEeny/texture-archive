import { ImageMetaSource } from '../imageMetaCompute';
import { renderPdfPage } from './pdfRender';
import { logger } from '../logger';

// dHash は 9×8 / 17×16 に縮約するため 256px で十分。thumb 配信解像度とも整合。
const PHASH_RENDER_LONG_EDGE = 256;
// ベクター/テキストのみのページ（pdfimages に画像なし）のフォールバック寸法
const DEFAULT_SIZE = 2048;

/**
 * PDF ファイルの各ページを 256px でラスタライズして ImageMetaSource を yield する。
 * width/height には pdfimages から取得したネイティブ寸法（または DEFAULT_SIZE）を設定し、
 * pHash 計算にはレンダリングしたバッファを使用する。
 * 個別ページのレンダリング失敗はスキップ（warn ログのみ）。
 */
export async function* pdfImageSources(
  pdfPath: string,
  pageCount: number,
  sizes: Map<number, { width: number; height: number }>
): AsyncGenerator<ImageMetaSource> {
  for (let idx = 0; idx < pageCount; idx++) {
    const pageNum = idx + 1;
    try {
      const buffer = await renderPdfPage(pdfPath, pageNum, PHASH_RENDER_LONG_EDGE);
      const sz = sizes.get(pageNum);
      yield {
        fileIndex: 0,
        entryIndex: idx,
        buffer,
        width: sz?.width ?? DEFAULT_SIZE,
        height: sz?.height ?? DEFAULT_SIZE
      };
    } catch (err) {
      logger.warn('pdf', `pHash render failed page=${pageNum}`, { err });
    }
  }
}

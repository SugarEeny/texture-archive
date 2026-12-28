/**
 * クライアント側 PDF レンダリングユーティリティ（pdfjs-dist 6.x）。
 * zip.js と同様に動的 import でロードし、初期バンドルサイズを変化させない。
 * WeakMap でパース済み PDFDocumentProxy をキャッシュし、同一 File オブジェクトへの
 * 重複ロードを防ぐ。
 */

import type * as PdfjsDistType from 'pdfjs-dist';

type PdfjsDist = typeof PdfjsDistType;

let pdfjsPromise: Promise<PdfjsDist> | null = null;

async function getPdfjsDist(): Promise<PdfjsDist> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = (await import('pdfjs-dist')) as PdfjsDist;
      // ワーカスクリプトのパスを設定（Vite の ?url import で文字列化）
      const workerSrc = new URL(
        '/node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url
      ).href;
      pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

// File → PDFDocumentProxy のキャッシュ（WeakMap で GC フレンドリー）
const docCache = new WeakMap<File, Promise<PdfjsDistType.PDFDocumentProxy>>();

async function getDoc(file: File): Promise<PdfjsDistType.PDFDocumentProxy> {
  const cached = docCache.get(file);
  if (cached) return cached;
  const promise = (async () => {
    const pdfjs = await getPdfjsDist();
    const arrayBuffer = await file.arrayBuffer();
    return pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  })();
  docCache.set(file, promise);
  return promise;
}

/**
 * PDF ページを指定 longEdge に収まるレンダースケールを計算する。
 * allowUpscale=false（デフォルト）の場合、ネイティブサイズより拡大しない。
 */
export function computeRenderScale(
  longEdge: number,
  maxLongEdge: number,
  allowUpscale = false
): number {
  if (longEdge <= 0) return 1.0;
  if (longEdge > maxLongEdge) return maxLongEdge / longEdge;
  if (allowUpscale && longEdge < maxLongEdge) return maxLongEdge / longEdge;
  return 1.0;
}

/** ブラウザで PDF のページ数を取得する */
export async function getPdfPageCountClient(file: File): Promise<number> {
  const doc = await getDoc(file);
  return doc.numPages;
}

/**
 * PDF の指定ページを JPEG Blob にレンダリングして返す。
 * maxLongEdge を超えないスケールで canvas に描画し、拡大は行わない。
 */
export async function renderPdfPageToBlob(
  file: File,
  pageNumber: number,
  maxLongEdge: number
): Promise<Blob> {
  const doc = await getDoc(file);
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1.0 });
  const nativeLongEdge = Math.max(viewport.width, viewport.height);
  const scale = computeRenderScale(nativeLongEdge, maxLongEdge);

  const canvas = document.createElement('canvas');
  const scaled = page.getViewport({ scale });
  canvas.width = Math.round(scaled.width);
  canvas.height = Math.round(scaled.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context not available');

  await page.render({ canvas, canvasContext: ctx, viewport: scaled }).promise;

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('canvas.toBlob returned null'));
      },
      'image/jpeg',
      0.9
    );
  });
}

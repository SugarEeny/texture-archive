import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolvePageLocation, isViewableContentType } from '../../helpers/viewerPaging';
import { readCbzPage } from '../../helpers/cbzReader';
import { parsePageQuality } from '../../helpers/pageQuality';
import { readPageCache, writePageCache } from '../../helpers/pageCache';
import { resizePageBuffer } from '../../helpers/pageResize';
import { renderPdfPage } from '../../helpers/pdf/pdfRender';
import { logger } from '../../helpers/logger';
import { readPageImage, PAGE_IMAGE_MIME_BY_EXT } from '../../helpers/renderedImage/readImageSource';
import { isRenderedImageFileName } from '../../helpers/renderedImage/renderedImageKinds';
import { withRenderedImageHttpError } from '../../helpers/renderedImage/renderedImageHttp';

/**
 * 配信する画像の作り方を変えたら上げる。ETag に入れて、ブラウザに残った古い変換結果を 304 で使い続けさせない。
 * r2: light の動く画像（GIF・アニメーション WebP）を先頭のコマの静止画でなく原寸で返すようにした
 */
const PAGE_RENDER_REV = 'r2';

export function createContentsPageRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/contents/:id/page/:n',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
      const n = parseInt(req.params.n as string, 10);
      if (Number.isNaN(n) || n < 1) throw new HttpError(400, 'Invalid page number');

      const q = parsePageQuality(req.query.q);

      const content = await db.content.findUnique({
        where: { id },
        select: {
          contentTypeId: true,
          path: true,
          deletedAt: true,
          updatedAt: true,
          contentFiles: {
            select: { fileIndex: true, fileName: true, length: true },
            orderBy: { fileIndex: 'asc' }
          }
        }
      });
      if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');
      if (!isViewableContentType(content.contentTypeId)) {
        throw new HttpError(400, 'Unsupported content type for viewer');
      }

      let location;
      try {
        location = resolvePageLocation(content, n, dataDir);
      } catch (e) {
        throw new HttpError(404, (e as Error).message);
      }

      const etag = `"${id}-${n}-${content.updatedAt.getTime()}-${q}-${PAGE_RENDER_REV}"`;
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'private, no-cache');

      // ── PDF ページ配信（ラスタライズ + キャッシュ） ─────────────────
      // original も PDF の場合は 2048 上限でレンダリングしてキャッシュする。
      // ベクター PDF に「オリジナル生バイト」は存在しないため、light 相当で統一する。
      if (location.isPdf) {
        const cacheQuality = q === 'original' ? 'light' : q;
        const cached = await readPageCache(dataDir, id, n, cacheQuality);
        if (cached) {
          res.setHeader('Content-Type', 'image/webp');
          res.send(cached);
          return;
        }

        // ページのネイティブ寸法を imageMeta から取得してレンダリングサイズを決定する
        const meta = await db.imageMeta.findFirst({
          where: { contentId: id, fileIndex: 0, entryIndex: n - 1 },
          select: { width: true, height: true }
        });
        const nativeLongEdge = meta ? Math.max(meta.width ?? 0, meta.height ?? 0) : 0;
        const targetLongEdge = q === 'thumb' ? 256 : Math.min(2048, nativeLongEdge || 2048);

        const pngBuf = await renderPdfPage(location.absolutePath, n, targetLongEdge);

        // thumb のみリサイズ（light/original はレンダリング時点で既に 2048 以内）
        let finalBuf: Buffer;
        if (q === 'thumb') {
          const resized = await resizePageBuffer(pngBuf, 'thumb').catch(() => null);
          finalBuf = resized ?? pngBuf;
        } else {
          // PNG → WebP 変換（sharp で lossless 相当）
          const webp = await resizePageBuffer(pngBuf, 'light').catch(() => null);
          finalBuf = webp ?? pngBuf;
        }

        writePageCache(dataDir, id, n, cacheQuality, finalBuf).catch((err) =>
          logger.warn('page', 'PDF cache write failed', { id, n, q, err })
        );
        res.setHeader('Content-Type', 'image/webp');
        res.send(finalBuf);
        return;
      }

      if (q !== 'original') {
        const cached = await readPageCache(dataDir, id, n, q);
        if (cached) {
          res.setHeader('Content-Type', 'image/webp');
          res.send(cached);
          return;
        }

        let originalBuf: Buffer;
        let originalMime: string;
        if (location.entryIndex !== null) {
          const { buffer, mimeType } = await readCbzPage(
            location.absolutePath,
            location.entryIndex
          );
          originalBuf = buffer;
          originalMime = mimeType;
        } else {
          // psd/clip は描画マスタ（webp/png）、それ以外はファイルそのもの＋拡張子から MIME
          const { buffer, mimeType } = await withRenderedImageHttpError(() =>
            readPageImage(location)
          );
          originalBuf = buffer;
          originalMime = mimeType;
        }

        let resized: Buffer | null;
        try {
          resized = await resizePageBuffer(originalBuf, q);
        } catch (err) {
          logger.warn('page', 'resize failed, fallback to original', { id, n, q, err });
          resized = null;
        }

        if (resized !== null) {
          writePageCache(dataDir, id, n, q, resized).catch((err) =>
            logger.warn('page', 'cache write failed', { id, n, q, err })
          );
          res.setHeader('Content-Type', 'image/webp');
          res.send(resized);
        } else {
          // 変換スキップ（長辺 ≤ 2048・light の動く画像・フォールバック）: オリジナルをそのまま返す
          res.setHeader('Content-Type', originalMime);
          res.send(originalBuf);
        }
        return;
      }

      if (location.entryIndex !== null) {
        const { buffer, mimeType } = await readCbzPage(location.absolutePath, location.entryIndex);
        res.setHeader('Content-Type', mimeType);
        res.send(buffer);
        return;
      }

      // psd/clip は original 要求でも描画マスタを返す（原本は psd ダウンロードで取れる）。
      // それ以外は従来どおりファイルをストリーミングする（バッファに全読みしない）
      if (isRenderedImageFileName(path.basename(location.absolutePath))) {
        const { buffer, mimeType } = await withRenderedImageHttpError(() =>
          readPageImage(location)
        );
        res.setHeader('Content-Type', mimeType);
        res.send(buffer);
        return;
      }

      const ext = path.extname(location.absolutePath).toLowerCase();
      res.setHeader('Content-Type', PAGE_IMAGE_MIME_BY_EXT[ext] ?? 'application/octet-stream');
      const stream = fs.createReadStream(location.absolutePath);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    })
  );

  return router;
}

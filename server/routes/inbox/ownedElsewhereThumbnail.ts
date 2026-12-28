import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { findContentThumbnailFile } from '../../helpers/contentThumbnailFile';

/** 照会の応答（`thumbnailUrl`）が指す作品の絵の URL。組み立てはここ 1 か所だけ */
export function buildOwnedContentThumbnailUrl(contentId: number): string {
  return `/api/inbox/owned-elsewhere/contents/${contentId}/thumbnail`;
}

/**
 * 照会の結果に出す作品の絵 `GET /inbox/owned-elsewhere/contents/:id/thumbnail`（`inbox:read`）。
 *
 * - 配るのは作品一覧と同じ絵（`/media/:id/thumbnail` と同じ実ファイル）。口を分けたのは
 *   拡張のキーに `media:read` を足さないため（足すと作品の全ページ・動画まで読めてしまう）
 * - 照会と同じ範囲: **ゴミ箱の作品は 404**。作品が無い・絵が無いも 404
 * - ルータ全体が admin 限定なので視聴制限は掛けない（admin は無制限）。`?api_key=` は
 *   QUERY_ALLOWED_SCOPES に `inbox:read` が無いので 401（Bearer で取りに来る前提）
 * - `Cache-Control: no-cache` — 絵を差し替えても URL は同じ。ETag で変わっていなければ 304
 */
export function registerOwnedElsewhereThumbnailRoute(
  router: Router,
  db: PrismaClient,
  dataDir: string
) {
  router.get(
    '/inbox/owned-elsewhere/contents/:id/thumbnail',
    asyncHandler(async (req, res) => {
      const raw = req.params.id as string;
      const id = /^\d+$/.test(raw) ? Number(raw) : null;
      const row =
        id === null
          ? null
          : await db.content.findUnique({ where: { id }, select: { deletedAt: true } });
      if (id === null || !row || row.deletedAt !== null) {
        throw new HttpError(404, 'サムネイルがありません');
      }
      const file = await findContentThumbnailFile(db, dataDir, id);
      if (!file) throw new HttpError(404, 'サムネイルがありません');
      res.sendFile(file, {
        cacheControl: false,
        dotfiles: 'allow', // .meta 配下を配るため（media.ts と同じ）
        headers: { 'Cache-Control': 'no-cache' }
      });
    })
  );
}

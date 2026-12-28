import fs from 'fs';
import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolveIconAbsolutePath } from '../../helpers/entityIcon';
import { collectedThumbnailContentType } from '../../helpers/inbox/collectedThumbnail';
import { parseCollectedId } from './collectedDto';

/**
 * 採録サムネイルの配信口 `GET /inbox/collected/:id/thumbnail`。
 *
 * URL は DTO 側（`collectedDto.ts` の `buildCollectedThumbnailUrl`）が組み立てる。ここはパスの
 * `:id` を受けるだけで自分の URL を知らない（組み立てを二重に持たない）。
 *
 * - 認可はルータ先頭の requireAdmin（`index.ts`）。追加のガードは要らない。API キーは Bearer なら
 *   `inbox:read` で読める（照会の結果の絵として拡張が読む → inbox-extension.md §27）。`?api_key=` は
 *   QUERY_ALLOWED_SCOPES（files / media 系）に無いので 401。admin 限定なので視聴制限も掛けない
 * - 配るのは拡張が送ってきたバイト列そのもの（保存時にマジックバイトだけ検証済み）。だから
 *   **Content-Type は中身を嗅がず拡張子から固定**し、`X-Content-Type-Options: nosniff` を付ける。
 *   閉じた表に無い拡張子は octet-stream へ倒さず 404（`collectedThumbnailContentType`）
 * - **`dotfiles: 'allow'` が無いと `.inbox/thumbnails` を express が黙って 404 にする**（media.ts と同じ）
 * - `Cache-Control: no-cache` — 再投函で絵が変わっても URL は同じなので、ブラウザには毎回確認させる。
 *   ETag / Last-Modified は sendFile が付けるので、変わっていなければ 304 で済む
 */
export function registerCollectedThumbnailRoute(router: Router, db: PrismaClient, dataDir: string) {
  router.get(
    '/inbox/collected/:id/thumbnail',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      const row =
        id === null
          ? null
          : await db.collectedMetadata.findUnique({
              where: { id },
              select: { thumbnailPath: true }
            });
      if (!row || row.thumbnailPath === null) throw new HttpError(404, 'サムネイルがありません');

      // DB 由来のパス。dataDir の外を指す値（改竄）は、拡張子や実体を見る前に 400 で止める
      const absolutePath = resolveIconAbsolutePath(dataDir, row.thumbnailPath);
      const contentType = collectedThumbnailContentType(row.thumbnailPath);
      if (contentType === null) throw new HttpError(404, 'サムネイルがありません');

      // 実体が無ければ 404（sendFile に任せると ENOENT が 500 に化ける）。同期 fs は使わない
      const exists = await fs.promises.stat(absolutePath).then(
        () => true,
        () => false
      );
      if (!exists) throw new HttpError(404, 'サムネイルがありません');

      res.sendFile(absolutePath, {
        cacheControl: false,
        dotfiles: 'allow',
        headers: {
          'Content-Type': contentType,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-cache'
        }
      });
    })
  );
}

import fs from 'fs';
import path from 'path';
import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolveIconAbsolutePath } from '../../helpers/entityIcon';
import { collectedThumbnailContentType } from '../../helpers/inbox/collectedThumbnail';
import { INBOX_PLAN_IMAGE_DIR } from '../../helpers/inbox/plans/planImageStore';
import { parseCollectedId } from './collectedDto';

/**
 * 届いたプランの画像の配信口 `GET /inbox/plans/:id/image`（受け皿に残した画像。`thumbnail.ts` が手本）。
 *
 * URL は DTO 側（`collectedPlanDto.ts`）が組み立てる。月額と同じ画面で使うので `money:read`
 * （`apiScopeRules.ts`）。Cookie セッションでも API キーでも通る。
 * - 配るのは拡張が送ってきたバイト列そのもの。**Content-Type は拡張子から固定**し nosniff を付ける
 *   （閉じた表に無い拡張子は 404）
 * - DB 由来のパスは、dataDir の外・`.inbox/plans` の外を指していれば 400（改竄対策）
 * - **`dotfiles: 'allow'` が無いと `.inbox` を express が黙って 404 にする**
 * - `Cache-Control: no-cache` — URL に版（`?v=`）が付くが、同じ URL でも確認させる（304 で済む）
 */
export function registerCollectedPlanImageRoute(router: Router, db: PrismaClient, dataDir: string) {
  router.get(
    '/inbox/plans/:id/image',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      const row =
        id === null
          ? null
          : await db.collectedPlan.findUnique({ where: { id }, select: { imagePath: true } });
      if (!row || row.imagePath === null) throw new HttpError(404, '画像がありません');

      const absolutePath = resolveIconAbsolutePath(dataDir, row.imagePath);
      const root = path.resolve(dataDir, ...INBOX_PLAN_IMAGE_DIR.split('/'));
      if (!absolutePath.startsWith(root + path.sep)) {
        throw new HttpError(400, 'imagePath が不正です');
      }
      const contentType = collectedThumbnailContentType(row.imagePath);
      if (contentType === null) throw new HttpError(404, '画像がありません');

      // 実体が無ければ 404（sendFile に任せると ENOENT が 500 に化ける）
      const exists = await fs.promises.stat(absolutePath).then(
        () => true,
        () => false
      );
      if (!exists) throw new HttpError(404, '画像がありません');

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

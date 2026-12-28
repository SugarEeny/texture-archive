import fs from 'fs';
import path from 'path';
import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolveIconAbsolutePath } from '../../helpers/entityIcon';
import { collectedThumbnailContentType } from '../../helpers/inbox/collectedThumbnail';
import { INBOX_PUBLISHER_PROFILE_DIR } from '../../helpers/inbox/publisherProfiles/publisherProfileStore';
import { loadPublisherInbox } from '../../helpers/inbox/publisherInbox/loadPublisherInbox';
import type { PublisherInboxResponse } from '../../helpers/inbox/publisherInbox/publisherInboxDtoTypes';
import { parseCollectedId } from './collectedDto';

/**
 * 届いたパブリッシャーのプロフィール（`inbox:read`。`apiScopeRules.ts`）。
 *
 * - `GET /inbox/publishers`: 未確定・確定済みの両方を返す（絞り込みは画面）。読み出しは `loadPublisherInbox`
 * - `GET /inbox/publisher-profiles/:id/icon`: 受け皿の画像。`creatorProfileDetail.ts` と同じ作り
 *   （Content-Type は拡張子から固定 + nosniff、受け皿の外を指すパスは 400、`dotfiles: 'allow'` が要る）
 */
export function registerPublisherInboxRoutes(router: Router, db: PrismaClient, dataDir: string) {
  router.get(
    '/inbox/publishers',
    asyncHandler(async (_req, res) => {
      const body: PublisherInboxResponse = { items: await loadPublisherInbox(db) };
      res.json(body);
    })
  );

  router.get(
    '/inbox/publisher-profiles/:id/icon',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      const row =
        id === null
          ? null
          : await db.collectedPublisherProfile.findUnique({
              where: { id },
              select: { iconPath: true }
            });
      const relPath = row?.iconPath ?? null;
      if (relPath === null) throw new HttpError(404, '画像がありません');

      const absolutePath = resolveIconAbsolutePath(dataDir, relPath);
      const root = path.resolve(dataDir, ...INBOX_PUBLISHER_PROFILE_DIR.split('/'));
      if (!absolutePath.startsWith(root + path.sep)) {
        throw new HttpError(400, '画像のパスが不正です');
      }
      const contentType = collectedThumbnailContentType(relPath);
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

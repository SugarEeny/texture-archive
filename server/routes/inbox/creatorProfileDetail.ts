import fs from 'fs';
import path from 'path';
import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolveIconAbsolutePath } from '../../helpers/entityIcon';
import { collectedThumbnailContentType } from '../../helpers/inbox/collectedThumbnail';
import { INBOX_CREATOR_PROFILE_DIR } from '../../helpers/inbox/creatorProfiles/profileImageStore';
import { compareCreatorProfile } from '../../helpers/inbox/creatorProfiles/profileComparison';
import { parseUrlList } from '../../helpers/inbox/creatorProfiles/reflectCreatorProfiles';
import type {
  CreatorProfileDetailResponse,
  MasterCreatorProfileDto,
  ReceivedCreatorProfileDto
} from '../../helpers/inbox/creators/creatorInboxDtoTypes';
import { parseCollectedId } from './collectedDto';

const imageUrl = (id: number, slot: 'icon' | 'cover', relPath: string | null): string | null =>
  relPath === null
    ? null
    : `/api/inbox/creator-profiles/${id}/${slot}?v=${encodeURIComponent(path.posix.basename(relPath))}`;

/**
 * 届いたクリエイターのプロフィールの比較と画像の配信（`inbox:read`。`apiScopeRules.ts`）。
 *
 * - `GET /inbox/creator-profiles/:id?creatorId=N`: 届いた値と、比べる相手のマスタ、比較表の行。
 *   creatorId が無ければ master は null（画像・リンクは「対応づけ後に反映」）。
 *   creatorId が数値でなければ 400、存在しなければ 404
 * - `GET /inbox/creator-profiles/:id/(icon|cover)`: 受け皿の画像。`planImage.ts` と同じ作り
 *   （Content-Type は拡張子から固定 + nosniff、受け皿の外を指すパスは 400、`dotfiles: 'allow'` が要る）
 */
export function registerCreatorProfileDetailRoutes(
  router: Router,
  db: PrismaClient,
  dataDir: string
) {
  router.get(
    '/inbox/creator-profiles/:id',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      const rawCreatorId = req.query.creatorId;
      let creatorId: number | null = null;
      if (rawCreatorId !== undefined) {
        creatorId = parseCollectedId(rawCreatorId);
        if (creatorId === null) throw new HttpError(400, 'creatorId が不正です');
      }
      const [profile, creator] = await Promise.all([
        id === null
          ? null
          : db.collectedCreatorProfile.findUnique({
              where: { id },
              include: { platform: { select: { name: true } } }
            }),
        creatorId === null
          ? null
          : db.creator.findUnique({
              where: { id: creatorId },
              select: {
                id: true,
                name: true,
                iconPath: true,
                coverPath: true,
                adult: true,
                links: { select: { url: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } }
              }
            })
      ]);
      if (!profile) throw new HttpError(404, 'プロフィールが見つかりません');
      if (creatorId !== null && !creator) throw new HttpError(404, 'クリエイターが見つかりません');

      const links = parseUrlList(profile.links, 'links', profile.id);
      const received: ReceivedCreatorProfileDto = {
        id: profile.id,
        platformId: profile.platformId,
        platform: profile.platform.name,
        externalId: profile.creatorExternalId,
        name: profile.name,
        userId: profile.userId,
        description: profile.description,
        links,
        category: profile.category,
        adult: profile.adult,
        iconUrl: imageUrl(profile.id, 'icon', profile.iconPath),
        coverUrl: imageUrl(profile.id, 'cover', profile.coverPath),
        lastSeenAt: profile.lastSeenAt.toISOString()
      };
      const master: MasterCreatorProfileDto | null = creator
        ? {
            id: creator.id,
            name: creator.name,
            links: creator.links.map((l) => l.url),
            iconPath: creator.iconPath,
            coverPath: creator.coverPath,
            adult: creator.adult
          }
        : null;
      const rows = compareCreatorProfile({
        profile: {
          name: profile.name,
          links,
          iconPath: profile.iconPath,
          coverPath: profile.coverPath,
          adult: profile.adult,
          reflectedCreatorId: profile.reflectedCreatorId,
          reflectedLinks: parseUrlList(profile.reflectedLinks, 'reflectedLinks', profile.id),
          reflectedIconHash: profile.reflectedIconHash,
          reflectedCoverHash: profile.reflectedCoverHash
        },
        master: creator,
        creatorId
      });
      const body: CreatorProfileDetailResponse = { profile: received, master, rows };
      res.json(body);
    })
  );

  for (const slot of ['icon', 'cover'] as const) {
    router.get(
      `/inbox/creator-profiles/:id/${slot}`,
      asyncHandler(async (req, res) => {
        const id = parseCollectedId(req.params.id);
        const row =
          id === null
            ? null
            : await db.collectedCreatorProfile.findUnique({
                where: { id },
                select: { iconPath: true, coverPath: true }
              });
        const relPath = row ? (slot === 'icon' ? row.iconPath : row.coverPath) : null;
        if (relPath === null) throw new HttpError(404, '画像がありません');

        const absolutePath = resolveIconAbsolutePath(dataDir, relPath);
        const root = path.resolve(dataDir, ...INBOX_CREATOR_PROFILE_DIR.split('/'));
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
}

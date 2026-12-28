import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import * as fs from 'fs';
import { findContentThumbnailFile } from '../helpers/contentThumbnailFile';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { tagVisibleWhere } from '../helpers/tagScope';
import type { AccessScope } from '../helpers/contentScope';
import { requireScope } from '../middleware/accessScope';
import { iconContentType, resolveIconAbsolutePath } from '../helpers/entityIcon';

// 直リンクで開かれても SVG 内のスクリプトや外部読み込みが動かないようにする
const SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

export function createMediaRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  const noCacheOptions = {
    cacheControl: false,
    dotfiles: 'allow' as const, // .meta フォルダ配下のサムネイルを配信できるように
    headers: { 'Cache-Control': 'no-cache' }
  };

  // 画像（アイコン / バナー / カバー）を持つエンティティ。URL は `/media/<種別>/:id/<slot>`。
  // load は DB に保存した data 相対パスを返す（未設定なら null / undefined）。
  // 行を足すだけで配信できる（パス解決・存在確認・ヘッダーは下の共通処理）
  const entityImages: {
    kind: string;
    slot: 'icon' | 'banner' | 'cover';
    load: (id: number, getScope: () => AccessScope) => Promise<string | null | undefined>;
  }[] = [
    {
      kind: 'publishers',
      slot: 'icon',
      load: async (id) =>
        (await db.publisher.findUnique({ where: { id }, select: { iconPath: true } }))?.iconPath
    },
    {
      kind: 'creators',
      slot: 'icon',
      load: async (id) =>
        (await db.creator.findUnique({ where: { id }, select: { iconPath: true } }))?.iconPath
    },
    {
      kind: 'creators',
      slot: 'cover',
      load: async (id) =>
        (await db.creator.findUnique({ where: { id }, select: { coverPath: true } }))?.coverPath
    },
    {
      kind: 'platforms',
      slot: 'icon',
      load: async (id) =>
        (await db.platform.findUnique({ where: { id }, select: { iconPath: true } }))?.iconPath
    },
    {
      kind: 'tags',
      slot: 'icon',
      // 見えない（R18 の）タグの画像は存在しないのと同じ 404
      load: async (id, getScope) =>
        (
          await db.tag.findFirst({
            where: { id, ...tagVisibleWhere(getScope()) },
            select: { iconPath: true }
          })
        )?.iconPath
    },
    {
      kind: 'subscription-plans',
      slot: 'banner',
      load: async (id) =>
        (await db.subscriptionPlan.findUnique({ where: { id }, select: { bannerPath: true } }))
          ?.bannerPath
    }
  ];

  for (const { kind, slot, load } of entityImages) {
    const notFound =
      slot === 'icon'
        ? 'Icon not found'
        : slot === 'cover'
          ? 'Cover not found'
          : 'Banner not found';
    router.get(
      `/media/${kind}/:id/${slot}`,
      asyncHandler(async (req, res) => {
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) {
          throw new HttpError(404, notFound);
        }
        // 保存形式を維持するため、拡張子は固定せず DB のパスから解決する
        const imagePath = await load(id, () => requireScope(req));
        if (!imagePath) {
          throw new HttpError(404, notFound);
        }
        const absolutePath = resolveIconAbsolutePath(dataDir, imagePath);
        // 同期 existsSync を避け、非同期 stat で存在確認（イベントループのブロック防止）
        const exists = await fs.promises.stat(absolutePath).then(
          () => true,
          () => false
        );
        if (!exists) {
          throw new HttpError(404, notFound);
        }
        const contentType = iconContentType(imagePath);
        res.type(contentType);
        if (contentType === 'image/svg+xml') {
          res.setHeader('Content-Security-Policy', SVG_CSP);
          res.setHeader('X-Content-Type-Options', 'nosniff');
        }
        res.sendFile(absolutePath, noCacheOptions);
      })
    );
  }

  router.get(
    '/media/:id/thumbnail',
    asyncHandler(async (req, res) => {
      const contentId = parseInt(req.params.id as string, 10);
      const thumbnailPath = await findContentThumbnailFile(db, dataDir, contentId);
      if (!thumbnailPath) {
        throw new HttpError(404, 'Thumbnail not found');
      }
      res.sendFile(thumbnailPath, noCacheOptions);
    })
  );

  return router;
}

import { Router } from 'express';
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { createRequireAdmin } from '../../helpers/auth';
import { getPageCacheRoot } from '../../helpers/pageCache';
import { measureTree } from '../../helpers/storage/usage/walk';
import {
  listStagingLeftovers,
  STAGING_DIR_NAME
} from '../../helpers/storage/usage/stagingLeftovers';
import {
  listTranscodeLeftovers,
  TRANSCODE_DIR_NAME
} from '../../helpers/storage/usage/transcodeLeftovers';
import { listInboxThumbnailOrphans } from '../../helpers/storage/usage/inboxThumbnailOrphans';
import {
  listInboxFileLeftovers,
  cleanupInboxFileLeftovers
} from '../../helpers/storage/usage/inboxFileLeftovers';
import {
  listInboxProfileImageOrphans,
  cleanupInboxProfileImageOrphans
} from '../../helpers/storage/usage/inboxProfileImageOrphans';
import { invalidateStorageUsageCache } from '../../helpers/storage/usage/cache';
import { INBOX_THUMBNAIL_DIR } from '../../helpers/inbox/collectedThumbnail';

/** 一度に指定できる件数の上限。壊れた入力で大量の rm を走らせない */
const MAX_STAGING_IDS = 500;

const stagingBodySchema = z.object({
  contentIds: z.array(z.number().int().positive()).max(MAX_STAGING_IDS)
});

/**
 * 削除系。表示（cleanup-targets）は全員、削除は admin 限定。
 *
 * transcoder そのものではなく「今アクティブな dir を返す関数」を受け取る。
 * ルータが必要としているのはこの一点だけで、テストでも任意の集合を注入できる。
 */
export function createStorageCleanupRouter(
  db: PrismaClient,
  dataDir: string,
  getActiveTranscodeDirs: () => Set<string>
) {
  const router = Router();

  router.get(
    '/storage/cleanup-targets',
    asyncHandler(async (_req, res) => {
      const [staging, transcode, pageCacheBytes, inboxThumbnails, inboxFiles, inboxProfileImages] =
        await Promise.all([
          listStagingLeftovers(dataDir, db),
          listTranscodeLeftovers(dataDir, getActiveTranscodeDirs()),
          measureTree(getPageCacheRoot(dataDir)),
          listInboxThumbnailOrphans(dataDir, db),
          listInboxFileLeftovers(dataDir, db),
          listInboxProfileImageOrphans(dataDir, db)
        ]);
      res.json({
        staging,
        transcode,
        pageCache: { bytes: pageCacheBytes },
        // ファイル名の配列は返さない。内部のハッシュ名は人にも UI にも意味が無い
        inboxThumbnails: { count: inboxThumbnails.items.length, bytes: inboxThumbnails.bytes },
        // こちらも識別子（束の id / tusd の Upload ID）は返さない。UI に出しても意味が無い
        inboxFiles: { count: inboxFiles.items.length, bytes: inboxFiles.bytes },
        // 取り込みのプロフィール・プランの画像の孤児。パスは返さない
        inboxProfileImages: {
          count: inboxProfileImages.items.length,
          bytes: inboxProfileImages.bytes
        }
      });
    })
  );

  router.delete(
    '/storage/page-cache',
    createRequireAdmin(),
    asyncHandler(async (_req, res) => {
      const root = getPageCacheRoot(dataDir);
      const deletedBytes = await measureTree(root);
      await fs.promises.rm(root, { recursive: true, force: true });
      invalidateStorageUsageCache();
      res.json({ deletedBytes });
    })
  );

  router.delete(
    '/storage/staging',
    createRequireAdmin(),
    asyncHandler(async (req, res) => {
      const parsed = stagingBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid contentIds', { issues: parsed.error.issues });
      }

      // クライアントの id をそのまま消さず、削除直前に再判定する。
      // 一覧取得〜削除の間に新しいアップロードが始まっている可能性があるため
      const { items } = await listStagingLeftovers(dataDir, db);
      const leftoverBytes = new Map(items.map((item) => [item.contentId, item.bytes]));

      const deleted: number[] = [];
      const skipped: { contentId: number; reason: string }[] = [];
      let deletedBytes = 0;

      for (const contentId of parsed.data.contentIds) {
        const bytes = leftoverBytes.get(contentId);
        if (bytes === undefined) {
          skipped.push({ contentId, reason: 'not-leftover' });
          continue;
        }
        // path.join に数値由来の文字列だけを渡すため、トラバーサルは成立しない
        const target = path.join(dataDir, STAGING_DIR_NAME, String(contentId));
        await fs.promises.rm(target, { recursive: true, force: true });
        deleted.push(contentId);
        deletedBytes += bytes;
      }

      invalidateStorageUsageCache();
      res.json({ deleted, skipped, deletedBytes });
    })
  );

  router.delete(
    '/storage/transcode',
    createRequireAdmin(),
    asyncHandler(async (_req, res) => {
      // アクティブ集合も削除直前に取り直す（この間に再生が始まっているかもしれない）
      const { items } = await listTranscodeLeftovers(dataDir, getActiveTranscodeDirs());

      let deletedBytes = 0;
      for (const item of items) {
        await fs.promises.rm(path.join(dataDir, TRANSCODE_DIR_NAME, item.name), {
          recursive: true,
          force: true
        });
        deletedBytes += item.bytes;
      }

      invalidateStorageUsageCache();
      res.json({ deleted: items.map((item) => item.name), deletedBytes });
    })
  );

  router.delete(
    '/storage/inbox-thumbnails',
    createRequireAdmin(),
    asyncHandler(async (_req, res) => {
      // 一覧取得〜削除の間に投函が完了して DB が参照し始めたファイルを消さないため、
      // 削除直前にもう一度判定し直す（/storage/staging・/storage/transcode と同じ作法）
      const { items } = await listInboxThumbnailOrphans(dataDir, db);

      let deletedBytes = 0;
      for (const item of items) {
        await fs.promises.unlink(path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'), item.name));
        deletedBytes += item.bytes;
      }

      invalidateStorageUsageCache();
      res.json({ deletedCount: items.length, deletedBytes });
    })
  );

  router.delete(
    '/storage/inbox-files',
    createRequireAdmin(),
    asyncHandler(async (_req, res) => {
      // 削除直前の再判定は cleanupInboxFileLeftovers が自前で行う
      // （束の入れ替え・完了が下見と削除の間に起きても消さないため）
      const { deletedCount, deletedBytes } = await cleanupInboxFileLeftovers(dataDir, db);
      invalidateStorageUsageCache();
      res.json({ deletedCount, deletedBytes });
    })
  );

  router.delete(
    '/storage/inbox-profile-images',
    createRequireAdmin(),
    asyncHandler(async (_req, res) => {
      // 削除直前の再判定は cleanupInboxProfileImageOrphans が自前で行う
      const { deletedCount, deletedBytes } = await cleanupInboxProfileImageOrphans(dataDir, db);
      invalidateStorageUsageCache();
      res.json({ deletedCount, deletedBytes });
    })
  );

  return router;
}

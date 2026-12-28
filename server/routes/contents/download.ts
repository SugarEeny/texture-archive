import { Router } from 'express';
import type { Response } from 'express';
import * as fs from 'fs/promises';
import path from 'path';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { logger } from '../../helpers/logger';
import { toAbsoluteContentPath } from '../../helpers/storage/contentStorage';
import { streamFile } from '../../helpers/streamFile';
import { isArchiveFile } from '../../helpers/archiveEntries';
import { openArchiveEntry } from '../../helpers/download/archiveEntryReader';
import { downloadMimeType } from '../../helpers/download/downloadMime';
import {
  buildContentDisposition,
  buildDownloadBaseName,
  resolveAuthorLabel
} from '../../helpers/download/downloadName';
import {
  buildDownloadFileName,
  buildDownloadPlan,
  type DownloadPlan
} from '../../helpers/download/downloadPlan';
import { parseSelection } from '../../helpers/download/downloadSelection';
import { isContentVisible } from '../../helpers/contentScope';
import {
  calcStoreZipSize,
  writeStoreZip,
  type StoreZipEntry
} from '../../helpers/download/storeZip';

/**
 * 作品ファイルのダウンロード。
 *
 * `/api/contents/:id` プレフィックスに `createContentAccessGuard` が掛かっているので
 * **root の視聴制限は自動で効く**。ただし選択に含まれるバリアントは素通りするため、
 * 1件ずつの判定は `buildDownloadPlan` が担う。
 *
 * 転送はブラウザの DL マネージャに任せる（クライアントは `<a download>` の直リンク）。
 * blob 経由にすると数 GB の作品でタブが落ちるため。
 */

const AUTHOR_INCLUDE = {
  contentPurchase: {
    select: { publisher: { select: { name: true } }, author: { select: { name: true } } }
  },
  contentSubscription: { select: { author: { select: { name: true } } } },
  contentSocialMedia: { select: { author: { select: { name: true } } } }
} as const;

const PLAN_SELECT = {
  id: true,
  title: true,
  label: true,
  path: true,
  deletedAt: true,
  maturityRatingId: true,
  parentContentId: true,
  contentFiles: { select: { fileIndex: true, fileName: true, originalName: true } },
  ...AUTHOR_INCLUDE
} as const;

export function createContentsDownloadRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/contents/:id/download',
    asyncHandler(async (req, res) => {
      const rootId = parseInt(req.params.id as string, 10);
      if (!Number.isInteger(rootId)) throw new HttpError(400, '作品IDが不正です');
      if (!req.scope) throw new HttpError(500, 'アクセススコープが構築されていません');

      const [root, variants] = await Promise.all([
        db.content.findUnique({ where: { id: rootId }, select: PLAN_SELECT }),
        db.content.findMany({ where: { parentContentId: rootId }, select: PLAN_SELECT })
      ]);
      if (!root) throw notFound();

      const selection = parseSelection(req.query.items as string | undefined, rootId);
      const plan = buildDownloadPlan(root, variants, selection, req.scope);
      const entries = await resolveEntries(plan, dataDir);
      const fileName = buildDownloadFileName(plan);

      res.setHeader('Content-Disposition', buildContentDisposition(fileName));

      const totalBytes = entries.reduce((sum, e) => sum + e.size, 0);
      logger.info('download', 'Content downloaded', {
        contentId: rootId,
        userId: req.user?.id,
        files: entries.length,
        bytes: totalBytes
      });

      if (entries.length === 1) {
        // 単一ファイルは原本をそのまま流す。streamFile が Range に対応しているので
        // ブラウザ側で中断→再開ができる
        if (isHeadRequest(req.method)) {
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Content-Type', downloadMimeType(entries[0].name));
          res.setHeader('Content-Length', String(entries[0].size));
          res.end();
          return;
        }
        streamFile(req, res, entries[0].absolutePath, downloadMimeType(entries[0].name));
        return;
      }

      await sendZip(req.method, res, entries);
    })
  );

  // cbz/zip の中の1エントリだけを落とす（詳細ページのファイル一覧の展開行から使う）
  router.get(
    '/contents/:id/download/entry',
    asyncHandler(async (req, res) => {
      const contentId = parseInt(req.params.id as string, 10);
      if (!Number.isInteger(contentId)) throw new HttpError(400, '作品IDが不正です');
      if (!req.scope) throw new HttpError(500, 'アクセススコープが構築されていません');

      const name = req.query.name;
      if (typeof name !== 'string' || !name) throw new HttpError(400, 'エントリ名が必要です');
      const fileIndex = parseInt((req.query.fileIndex as string) ?? '0', 10);
      if (!Number.isInteger(fileIndex) || fileIndex < 0) {
        throw new HttpError(400, 'fileIndex が不正です');
      }

      const content = await db.content.findUnique({
        where: { id: contentId },
        select: { ...PLAN_SELECT, parentContent: { select: AUTHOR_INCLUDE } }
      });
      if (!content || content.deletedAt || !content.path) throw notFound();
      // 単品ガードと同じ判定をここでも行う（ガード未装着の経路で素通りさせない）
      if (!isContentVisible(req.scope, content.maturityRatingId)) throw notFound();

      const file = content.contentFiles.find((f) => f.fileIndex === fileIndex);
      if (!file?.fileName || !isArchiveFile(file.fileName)) throw notFound();

      const absolutePath = path.join(toAbsoluteContentPath(dataDir, content.path), file.fileName);
      const entry = await openArchiveEntry(absolutePath, name);
      if (!entry) throw notFound();
      try {
        const entryName = path.basename(name);
        const baseName = buildDownloadBaseName(
          resolveAuthorLabel(content, content.parentContent ?? undefined),
          content.title,
          content.id
        );
        res.setHeader('Content-Disposition', buildContentDisposition(`${baseName} - ${entryName}`));
        res.setHeader('Content-Type', downloadMimeType(entryName));
        res.setHeader('Content-Length', String(entry.size));
        if (isHeadRequest(req.method)) {
          res.end();
          return;
        }
        // メモリに丸ごと載せず流す。途中で壊れたら長さが合わないので接続ごと切る
        await entry.stream(res);
        res.end();
      } catch (err) {
        logger.warn('download', 'entry stream failed', { contentId, err });
        res.destroy();
      } finally {
        await entry.close();
      }
    })
  );

  return router;
}

function notFound(): HttpError {
  return new HttpError(404, 'ダウンロード対象が見つかりません');
}

function isHeadRequest(method: string): boolean {
  return method === 'HEAD';
}

/**
 * 実ファイルを stat して zip エントリに落とす。
 *
 * DB の `ContentFile.fileSize` を使わないのは、古い行では null があり得るうえ、
 * 実体とずれていると `Content-Length` と転送量が食い違ってレスポンスが壊れるため。
 */
async function resolveEntries(plan: DownloadPlan, dataDir: string): Promise<StoreZipEntry[]> {
  return Promise.all(
    plan.files.map(async (file) => {
      const absolutePath = path.join(
        toAbsoluteContentPath(dataDir, file.contentPath),
        file.fileName
      );
      const stat = await fs.stat(absolutePath).catch(() => null);
      if (!stat?.isFile()) throw notFound();
      return { name: file.zipName, absolutePath, size: stat.size };
    })
  );
}

async function sendZip(method: string, res: Response, entries: StoreZipEntry[]): Promise<void> {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Length', String(calcStoreZipSize(entries)));
  // zip は途中から組み立て直せないので、部分取得は受け付けない
  res.setHeader('Accept-Ranges', 'none');
  if (isHeadRequest(method)) {
    res.end();
    return;
  }
  await writeStoreZip(res, entries);
  res.end();
}

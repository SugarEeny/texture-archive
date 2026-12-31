import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import {
  FOLDER_IMPORT_TASK_ID,
  FOLDER_IMPORT_TASK_LABELS,
  type FolderImportSettings,
  type FolderImportStatusDto
} from '../../helpers/folderImport/importDtoTypes';
import {
  listImportFolders,
  openImportRoot,
  resolveImportPath
} from '../../helpers/folderImport/importRoot';
import { listImportScans } from '../../helpers/folderImport/importScanQueries';
import { runImportRematch, runImportScan } from '../../helpers/folderImport/runImportScan';
import { sampleImportNames } from '../../helpers/folderImport/sampleImportNames';
import { requireImportRoot, type FolderImportDeps } from './deps';
import { parseInput } from './params';

const settingsSchema = z
  .object({
    rootPath: z.string().max(4096),
    contentTypeId: z.string(),
    route: z.enum(['purchase', 'subscription', 'social_media']),
    platformId: z.number().int().positive().nullable(),
    unit: z.enum(['folder', 'file', 'id']),
    fallbackRatingId: z.string().nullable(),
    compareMode: z.enum(['quick', 'full']).default('quick')
  })
  .strict();

/** 設定の形と、参照先のマスタがあることを確かめる */
async function parseSettings(db: PrismaClient, body: unknown): Promise<FolderImportSettings> {
  const settings = parseInput(settingsSchema, body);
  const { contentTypeId, platformId, fallbackRatingId } = settings;
  const [contentType, platform, rating] = await Promise.all([
    db.contentType.findUnique({ where: { id: contentTypeId }, select: { id: true } }),
    platformId === null ? null : db.platform.findUnique({ where: { id: platformId } }),
    fallbackRatingId === null
      ? null
      : db.maturityRating.findUnique({ where: { id: fallbackRatingId } })
  ]);
  if (!contentType || contentTypeId === 'article') {
    throw new HttpError(400, 'この作品形式では取り込めません');
  }
  if (platformId !== null && !platform) {
    throw new HttpError(400, 'プラットフォームが見つかりません');
  }
  if (fallbackRatingId !== null && !rating) {
    throw new HttpError(400, 'レーティングが見つかりません');
  }
  return settings;
}

export function registerFolderImportScanRoutes(router: Router, deps: FolderImportDeps): void {
  const { db, registry } = deps;

  router.get(
    '/folder-import/status',
    asyncHandler(async (_req, res) => {
      const [root, scans] = await Promise.all([
        openImportRoot(deps.importDir, deps.dataDir),
        listImportScans(db)
      ]);
      res.json({
        root: root.available ? { available: true, writable: root.writable } : root,
        scans
      } satisfies FolderImportStatusDto);
    })
  );

  router.get(
    '/folder-import/folders',
    asyncHandler(async (req, res) => {
      const relPath = typeof req.query.path === 'string' ? req.query.path : '';
      const root = await requireImportRoot(deps);
      res.json({ folders: await listImportFolders(root, relPath) });
    })
  );

  router.post(
    '/folder-import/sample',
    asyncHandler(async (req, res) => {
      const settings = await parseSettings(db, req.body);
      const root = await requireImportRoot(deps);
      res.json({ rows: await sampleImportNames(db, root, settings) });
    })
  );

  router.post(
    '/folder-import/scans',
    asyncHandler(async (req, res) => {
      const settings = await parseSettings(db, req.body);
      const rootRealPath = await requireImportRoot(deps);
      await resolveImportPath(rootRealPath, settings.rootPath);
      // 作品形式や入手経路を変えると、途中まで進んだ取り込みの残りが別の設定で入ってしまう
      const pending = await db.folderImportItem.count({
        where: { scan: { rootPath: settings.rootPath }, state: { in: ['queued', 'running'] } }
      });
      if (pending > 0) {
        throw new HttpError(409, `このフォルダには、取り込みの途中の作品が ${pending} 件あります`);
      }
      // 設定を書くのは始まってから。先に書くと、409 で始められなかったときに設定だけ変わる
      const task = registry.start(
        { id: FOLDER_IMPORT_TASK_ID, label: FOLDER_IMPORT_TASK_LABELS.scan },
        async (ctx) => {
          const started = { ...settings, status: 'scanning', errorMessage: null };
          const { id } = await db.folderImportScan.upsert({
            where: { rootPath: settings.rootPath },
            create: started,
            update: started
          });
          return runImportScan(ctx, db, { rootRealPath, scanId: id });
        }
      );
      res.status(202).json({ task });
    })
  );

  router.post(
    '/folder-import/rematch',
    asyncHandler(async (_req, res) => {
      const task = registry.start(
        { id: FOLDER_IMPORT_TASK_ID, label: FOLDER_IMPORT_TASK_LABELS.rematch },
        (ctx) => runImportRematch(ctx, db)
      );
      res.status(202).json({ task });
    })
  );
}

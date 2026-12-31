import { Router } from 'express';
import { createRequireAdmin } from '../../helpers/auth';
import { registerFolderImportDecisionRoutes } from './decisions';
import type { FolderImportDeps } from './deps';
import { registerFolderImportItemRoutes } from './items';
import { registerFolderImportRunRoutes } from './runs';
import { registerFolderImportScanRoutes } from './scans';
import { registerFolderImportSourceCleanupRoutes } from './sourceCleanup';

/**
 * NAS などのフォルダから取り込む。移行元はサーバーの中のファイルなので、読むだけの口も管理者限定。
 * パスを限定せずに requireAdmin を掛けると、後ろの API まで 403 になる（`routes/export.ts` と同じ）。
 */
export function createFolderImportRouter(deps: FolderImportDeps): Router {
  const router = Router();
  router.use('/folder-import', createRequireAdmin());
  registerFolderImportScanRoutes(router, deps);
  registerFolderImportItemRoutes(router, deps);
  registerFolderImportDecisionRoutes(router, deps);
  registerFolderImportRunRoutes(router, deps);
  registerFolderImportSourceCleanupRoutes(router, deps);
  return router;
}

import { Router } from 'express';
import type { BackgroundTaskRegistry } from '../helpers/backgroundTasks/taskRegistry';
import type { PrismaClient } from '../helpers/prismaClient';
import { createDuplicateBackfillRouter } from './duplicates/backfill';
import { createDuplicateDismissalsRouter } from './duplicates/dismissals';
import { createDuplicateFileSourceRouter } from './duplicates/fileSource';
import { createFingerprintStatusRouter } from './duplicates/fingerprintStatus';
import { createDuplicateMergeRouter } from './duplicates/merge';
import { createDuplicateScanRouter } from './duplicates/scan';

/**
 * 重複整理の API。
 *
 * **`/contents/` 配下に置かない。** server/index.ts が `/api/contents/:id` に単品ガードを
 * 貼っているので `:id='duplicates'` として捕まる。さらに contents 系ルータの
 * `router.get('/contents/:id')` が先に一致して parseInt('duplicates') = NaN になる。
 * マウント順で回避することもできるが、順序という暗黙の前提に機能を預けたくない。
 */
export function createDuplicatesRouter(
  db: PrismaClient,
  dataDir: string,
  registry: BackgroundTaskRegistry
): Router {
  const router = Router();
  router.use(createDuplicateScanRouter(db));
  router.use(createFingerprintStatusRouter(db));
  router.use(createDuplicateBackfillRouter(db, dataDir, registry));
  router.use(createDuplicateDismissalsRouter(db));
  router.use(createDuplicateFileSourceRouter(db, dataDir));
  router.use(createDuplicateMergeRouter(db, dataDir));
  return router;
}

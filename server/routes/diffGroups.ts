import { Router } from 'express';
import { createRequireAdmin } from '../helpers/auth';
import type { BackgroundTaskRegistry } from '../helpers/backgroundTasks/taskRegistry';
import type { PrismaClient } from '../helpers/prismaClient';
import { createDiffGroupBackfillRouter } from './diffGroups/backfill';
import { createDiffGroupStatusRouter } from './diffGroups/status';

/**
 * 差分グループの一括走査の API。
 *
 * **`/contents/` 配下に置かない。** server/index.ts が `/api/contents/:id` に単品ガードを
 * 貼っているので `:id='diff-groups'` として捕まる。さらに contents 系ルータの
 * `router.get('/contents/:id')` が先に一致して parseInt('diff-groups') = NaN になる
 * （`duplicates.ts` と同じ理由）。
 *
 * 観測（一覧・中断・破棄）は `/api/background-tasks` に共通化されている。ここに置くのは
 * 開始（引数がタスク固有）と、未走査件数の確認だけ。
 */
export function createDiffGroupsRouter(
  db: PrismaClient,
  dataDir: string,
  registry: BackgroundTaskRegistry
): Router {
  const router = Router();
  // サーバー全体の保守作業であって、閲覧専用ユーザーが見て得るものが無い
  // （router.use(createRequireAdmin()) だと本ルータを素通りする他の /api まで 403 になる
  // ため、パスを '/diff-groups' に限定する。backgroundTasks.ts と同じ）
  router.use('/diff-groups', createRequireAdmin());
  router.use(createDiffGroupStatusRouter(db));
  router.use(createDiffGroupBackfillRouter(db, dataDir, registry));
  return router;
}

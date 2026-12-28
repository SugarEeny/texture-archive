import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { getConfig } from '../../config/appConfig';
import { createStatsSessionRouter } from './session';
import { createStatsActivityRouter } from './activity';
import { createStatsTransferRouter } from './transfer';
import { createStatsLibraryRouter } from './library';
import { createStatsHealthRouter } from './health';
import { createStatsRankingsRouter } from './rankings';
import { createStatsTagsRouter } from './tags';
import { createStatsMoneyRouter } from './money';

/**
 * 統計まわりのルータ束ね。
 *
 * サブルータはプレフィックスを付けずフルパス（`/stats/...`）を宣言する
 * （storage/index.ts と同じ流儀）。
 *
 * `dataDir` は集計の意味を決める設定（`data/settings.json` の `stats`）の置き場所。
 * `server/index.ts` は `createStatsRouter(db)` で配線済みなので既定値を持たせてある
 * （テストは一時ディレクトリを渡して出荷時既定で集計させる）。
 */
export function createStatsRouter(db: PrismaClient, dataDir: string = getConfig().dataDir) {
  const router = Router();
  router.use(createStatsSessionRouter(db));
  router.use(createStatsActivityRouter(db, dataDir));
  router.use(createStatsTransferRouter(db, dataDir));
  router.use(createStatsLibraryRouter(db, dataDir));
  router.use(createStatsHealthRouter(db, dataDir));
  router.use(createStatsRankingsRouter(db, dataDir));
  router.use(createStatsTagsRouter(db, dataDir));
  // 金額系は admin 限定。ルータ内でパスを '/stats/money' に絞って requireAdmin を貼っている
  router.use(createStatsMoneyRouter(db, dataDir));
  return router;
}

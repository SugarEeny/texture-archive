import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { registerCollectedFilesDetailRoute } from './filesDetail';
import { registerCollectedFileServeRoute } from './filesServe';
import { registerCollectedFilesDeleteRoute } from './filesDelete';
import { registerCollectedFilesStageRoute } from './filesStage';

/**
 * 作品ファイル（束 = `CollectedFileSet`）の詳細・配信・削除・staging への 4 本の口。
 * 実装は口ごとに分けてある:
 *
 * - `GET /inbox/collected/:id/files` — 束の詳細（`filesDetail.ts`）
 * - `GET /inbox/collected/:id/files/:index` — 完了済み束の index 番目を配る（`filesServe.ts`）
 * - `DELETE /inbox/collected/:id/files?setId=` — 人が完了済みの束を捨てる（`filesDelete.ts`）
 * - `POST /inbox/collected/:id/files/stage` — 完了済みの束を作品の staging スロットへ置く
 *   （`filesStage.ts`）
 *
 * 認可はルータ先頭の requireAdmin（`index.ts`）に乗るが、`apiScopeRules.ts` には
 * 総称規則に黙って乗らず明示の行を足す（`resolved.ts` と同じ流儀。詳細は各ファイルの
 * JSDoc を参照）。
 */
export function registerCollectedFilesRoutes(router: Router, db: PrismaClient, dataDir: string) {
  registerCollectedFilesDetailRoute(router, db, dataDir);
  registerCollectedFileServeRoute(router, db, dataDir);
  registerCollectedFilesDeleteRoute(router, db, dataDir);
  registerCollectedFilesStageRoute(router, db, dataDir);
}

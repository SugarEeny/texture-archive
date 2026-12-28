import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { createRequireAdmin } from '../../helpers/auth';
import { createUploadsProxy } from './uploadsProxy';
import { registerInboxUploadsCreateRoute } from './uploadsCreate';
import { registerInboxUploadsResumeRoute } from './uploadsResume';
import { registerPendingFilesDiscardRoute } from './pendingFilesDiscard';
import type { UploadGateDeps } from '../../helpers/uploads/uploadGate';

/**
 * 実体ファイル（採録に添える原寸画像・本文テキスト）を tusd へ送る中継口。
 * 既存の `/api/upload`（作品のアップロード）と同じ tusd を使うが、口は別に分ける
 * — 拡張のキー（inbox:write）に作品側のアップロード権限まで渡さないため。実装は口ごとに
 * 分けてある:
 *
 * - `uploadsProxy.ts` — tusd への中継本体（`createProxyMiddleware` の設定・Upload-Metadata
 *   の作り直し・Location の書き換え）
 * - `uploadsCreate.ts` — `POST /inbox/uploads`（作成）の事前検証と `OPTIONS`（ディスカバリ）
 * - `uploadsResume.ts` — `HEAD/PATCH/DELETE /inbox/uploads/:uploadId`（再開・中断。
 *   `.info` の読み取りと通信の記録 markUploadStart/markUploadEnd/clearUploadRecord）
 * - `pendingFilesDiscard.ts` — `DELETE /inbox/collected/:id/pending-files`
 *   （受信途中の束の破棄）
 *
 * `uploadGateDeps` はテストで `getFreeBytes` を固定値に差し替えるための注入口
 * （`server/helpers/uploads/uploadGate.ts` の `UploadGateDeps` 参照）。
 */
export function createInboxUploadsRouter(
  db: PrismaClient,
  dataDir: string,
  tusdUrl: string,
  uploadGateDeps: Partial<UploadGateDeps> = {}
) {
  const router = Router();

  // このルータ独自にも admin を要求する（登録先の createInboxRouter が
  // `router.use('/inbox', createRequireAdmin())` を持つのと同じ保護。こちらは別ルータの
  // ため引き継がれない。HEAD は writeGuard が素通しする＝ここが無いと唯一の関門になる）
  router.use('/inbox/uploads', createRequireAdmin());
  router.use('/inbox/collected/:id/pending-files', createRequireAdmin());

  const uploadsProxy = createUploadsProxy(tusdUrl);
  registerInboxUploadsCreateRoute(router, db, uploadsProxy, dataDir, uploadGateDeps);
  registerInboxUploadsResumeRoute(router, dataDir, uploadsProxy);
  registerPendingFilesDiscardRoute(router, db, dataDir);

  return router;
}

import { Router } from 'express';
import { asyncHandler } from '../helpers/asyncHandler';
import { logger } from '../helpers/logger';
import type { PrismaClient } from '../helpers/prismaClient';
import { resolveTusdHookTarget } from './tusdHookTarget';
import type { TusdHookPayload } from './tusdHookTarget';
import { handleStagingTarget } from './tusdHookStaging';
import { cleanupTusdUpload, handleInboxTarget } from './tusdHookInbox';

// 振り分けの純関数・型は `tusdHookTarget.ts` に切り出してあるが、既存の import 元
// （`tusdHooks.test.ts` 等）を変えずに済むようここから再 export する
export { resolveTusdHookTarget, resolveTusdStagingMove } from './tusdHookTarget';
export type {
  TusdUploadInfo,
  TusdHookPayload,
  StagingMovePlan,
  InboxUploadTarget,
  StagingUploadTarget,
  InvalidInboxUploadTarget,
  TusdHookTarget
} from './tusdHookTarget';

/**
 * tusd → Express の pre-finish / post-finish フックを受け、完了ファイルを「採録の実体（inbox）」か
 * 「作品の staging」かへ振り分ける。
 *
 * - 作品の staging へは **pre-finish** で移す。pre-finish は最後のチャンクへの応答の前に届くので、
 *   画面がアップロードの完了を見た時点で必ず staging にある。post-finish は応答と別に遅れて届き、
 *   画面が先に finalize を呼ぶと staging が空のまま「完了」になっていた
 * - 採録は **post-finish** で処理する。ファイル全体の SHA-256 を読み直すため、pre-finish で行うと
 *   大きなファイルほど完了の応答が遅れる
 *
 * 認証ガードの外にマウントする（tusd は cookie を持たない）
 * ため、共有シークレットを URL パスで照合する（tusd はフック HTTP リクエストにカスタムヘッダを
 * 付けられないため、シークレットは URL 末尾に載せる）。
 *
 * 振り分けの実装は口ごとに分けてある:
 * - `tusdHookTarget.ts` — 振り分けの純関数（`resolveTusdHookTarget` / `resolveTusdStagingMove`）
 *   とアップロード ID・10進整数の検証
 * - `tusdHookStaging.ts` — 作品の staging への移動の処理
 * - `tusdHookInbox.ts` — 採録の作品ファイルへの振り分けの処理（`acceptCollectedFile` 呼び出し・
 *   `.info` の削除・通信の記録の消去）
 */
export function createTusdHookRouter(dataDir: string, db: PrismaClient, secret?: string) {
  const router = Router();

  const handle = asyncHandler(async (req, res) => {
    if (secret && req.params.secret !== secret) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const payload = req.body as TusdHookPayload;
    // pre-finish / post-finish 以外（Type 明示あり）は無視
    if (payload?.Type && payload.Type !== 'post-finish' && payload.Type !== 'pre-finish') {
      res.json({});
      return;
    }

    const target = resolveTusdHookTarget(payload, dataDir);
    if (!target) {
      logger.warn('upload', 'tusd hook: could not route the upload, skipped', {
        type: payload?.Type
      });
      res.json({});
      return;
    }

    // 失敗は握りつぶして 200 を返す（tusd のフック再送ループを避ける。実体は .tusd_uploads に
    // 残るか、inbox 側の検証で既に削除済みかのどちらか。前者は手動回収可能）
    try {
      if (target.kind === 'staging') {
        await handleStagingTarget(target.plan);
      } else if (payload.Type === 'pre-finish') {
        // 採録は post-finish で処理する（上の注記）
      } else if (target.kind === 'invalid-inbox') {
        await cleanupTusdUpload(dataDir, target.uploadId);
        logger.warn('inbox', 'tusd hook: invalid inboxSetId/inboxIndex, discarded the file', {
          uploadId: target.uploadId
        });
      } else {
        await handleInboxTarget(db, dataDir, target);
      }
    } catch (err) {
      logger.error('upload', 'Error while handling the tusd post-finish hook', err);
    }
    res.json({});
  });

  router.post('/', handle);
  router.post('/:secret', handle);

  return router;
}

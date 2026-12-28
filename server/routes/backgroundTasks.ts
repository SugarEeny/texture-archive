import { Router } from 'express';
import { createRequireAdmin } from '../helpers/auth';
import { asyncHandler } from '../helpers/asyncHandler';
import type { BackgroundTaskRegistry } from '../helpers/backgroundTasks/taskRegistry';
import { HttpError } from '../helpers/HttpError';

/**
 * バックグラウンドタスクの観測 API。
 *
 * **開始はここに置かない。** 開始の引数はタスクごとに違う（指紋の走査なら種別の選択）
 * ので、種類ごとの API に残す。共通にするのは「一覧・中断・破棄」だけで、
 * 新しいタスクを足してもこのルータとヘッダーの UI は変えなくて済む。
 *
 * GET も含め admin 限定。writeGuard は GET を素通しするので、ここで明示的に塞ぐ。
 * サーバ全体の保守作業の進捗であって、閲覧専用ユーザーが見て得るものが無い。
 */

/** 種類キーに使ってよい文字。パスに変な値が来ても素通りさせない */
const TASK_ID = /^[a-z][a-z0-9-]{0,63}$/;

export function createBackgroundTasksRouter(registry: BackgroundTaskRegistry): Router {
  const router = Router();

  // パスを '/background-tasks' に限定する。router.use(createRequireAdmin()) と書くと
  // 本ルータを素通りする他の /api リクエストまで 403 になる（users.ts と同じ）
  router.use('/background-tasks', createRequireAdmin());

  router.get(
    '/background-tasks',
    asyncHandler(async (_req, res) => {
      res.json({ tasks: registry.list() });
    })
  );

  // 中断は「要求」であって即時停止ではない。実処理は次の 1 件を始める前に降りるので、
  // 200 が返っても状態はしばらく running のまま
  router.post(
    '/background-tasks/:id/cancel',
    asyncHandler(async (req, res) => {
      const id = parseTaskId(req.params.id);
      if (!registry.cancel(id)) throw new HttpError(404, '実行中のタスクが見つかりません');
      res.json({ task: registry.get(id) });
    })
  );

  router.delete(
    '/background-tasks/:id',
    asyncHandler(async (req, res) => {
      const id = parseTaskId(req.params.id);
      const task = registry.get(id);
      if (task === null) throw new HttpError(404, 'タスクが見つかりません');
      // 走行中を消せてしまうと、進捗の見えない処理が裏で走り続けることになる
      if (!registry.dismiss(id)) throw new HttpError(409, '実行中のタスクは破棄できません');
      res.status(204).end();
    })
  );

  return router;
}

function parseTaskId(raw: unknown): string {
  if (typeof raw !== 'string' || !TASK_ID.test(raw)) {
    throw new HttpError(400, 'タスクの種類が不正です');
  }
  return raw;
}

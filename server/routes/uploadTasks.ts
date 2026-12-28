import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import {
  createUploadTaskSchema,
  uploadTaskEventSchema,
  uploadTaskListQuerySchema
} from '../helpers/uploadTasks/uploadTaskSchema';
import { toUploadTaskDto, uploadTaskDtoInclude } from '../helpers/uploadTasks/uploadTaskDto';
import {
  listActiveUploadTasks,
  listHistoryUploadTasks
} from '../helpers/uploadTasks/uploadTaskQueries';
import {
  applyUploadTaskEventById,
  closeAbandonedUploadTasks,
  createUploadTask,
  readTaskRetentionDays
} from '../helpers/uploadTasks/uploadTaskWrites';

/**
 * アップロードタスク（作品の追加・編集のアップロード履歴）。
 *
 * - GET: 一般ユーザーは自分の分だけ（userId クエリは無視）、admin は全員分（userId で絞れる）。
 *   冒頭で放置（heartbeat が 24 時間途絶）の締めを実行する
 * - POST / POST :id/events: 書き込みは writeGuard の既定どおり admin 限定（ここでは足さない）。
 *   受け付けない遷移も 200（applied=false）で返す
 *
 * サーバーのイベント（finalize_*）は finalize ルートが直接書く。ここから申告はできない。
 */
export function createUploadTasksRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  function requireUser(req: { user?: { id: string; username: string; role: string } }) {
    if (!req.user) throw new HttpError(401, '認証が必要です');
    return req.user;
  }

  async function fetchDto(id: string) {
    const row = await db.uploadTask.findUniqueOrThrow({
      where: { id },
      include: uploadTaskDtoInclude
    });
    return toUploadTaskDto(row);
  }

  router.get(
    '/upload-tasks',
    asyncHandler(async (req, res) => {
      const user = requireUser(req);
      const parsed = uploadTaskListQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message ?? '入力内容に不備があります');
      }
      const q = parsed.data;
      // 一般ユーザーは自分に固定する（クエリの userId は無視）
      const userId = user.role === 'admin' ? q.userId : user.id;

      await closeAbandonedUploadTasks(db, new Date());
      res.json(
        q.scope === 'active'
          ? await listActiveUploadTasks(db, { userId })
          : await listHistoryUploadTasks(db, {
              userId,
              result: q.result,
              cursor: q.cursor,
              limit: q.limit
            })
      );
    })
  );

  router.post(
    '/upload-tasks',
    asyncHandler(async (req, res) => {
      const user = requireUser(req);
      const parsed = createUploadTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message ?? '入力内容に不備があります');
      }
      const retentionDays = await readTaskRetentionDays(dataDir);
      const { task, created } = await createUploadTask(db, user, parsed.data, { retentionDays });
      res.status(created ? 201 : 200).json({ task: await fetchDto(task.id) });
    })
  );

  router.post(
    '/upload-tasks/:id/events',
    asyncHandler(async (req, res) => {
      const user = requireUser(req);
      const parsed = uploadTaskEventSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message ?? '入力内容に不備があります');
      }
      const id = String(req.params.id);
      const result = await applyUploadTaskEventById(db, id, parsed.data, {
        // admin は全員分を触れる。一般ユーザーは自分の行だけ（他人の行は「無い」扱い）
        ownerUserId: user.role === 'admin' ? undefined : user.id
      });
      if (!result.found) throw new HttpError(404, 'アップロードタスクが見つかりません');
      res.json({ applied: result.applied, task: await fetchDto(id) });
    })
  );

  return router;
}

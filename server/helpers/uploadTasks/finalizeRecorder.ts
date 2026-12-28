import type { BookmarkCarryResult } from '../bookmarkCarry/bookmarkCarryTypes';
import type { PrismaClient } from '../prismaClient';
import { logger } from '../logger';
import { invalidateBusyContents } from './busyContents';
import { applyUploadTaskEventById } from './uploadTaskWrites';
import type { UploadTaskServerEvent } from './uploadTaskTypes';

export interface FinalizeRecorder {
  /** finalizing へ。対象のタスクでなければ以降の記録も全部何もしない */
  start(): Promise<void>;
  /** bookmarkResult: 上げ直しで付け替えたブックマークの合算結果（無ければ省く） */
  succeed(bookmarkResult?: BookmarkCarryResult | null): Promise<void>;
  fail(message: string): Promise<void>;
}

interface RecorderParams {
  /** body.uploadTaskId（信用しない。文字列でなければ無視） */
  uploadTaskId: unknown;
  contentId: number;
  /** finalize を呼んだユーザー。他人のタスクは記録しない */
  userId: string | undefined;
}

/**
 * finalize の開始・成功・失敗をアップロードタスクへ記録する。
 *
 * - id が無い / 他人のタスク / 別作品のタスクなら何もしない（記録のために finalize を失敗させない）
 * - 記録の失敗は logger.warn で握る。呼び出し側は try/catch を書かなくてよい
 * - **結果のイベントをストリームへ書く前に `await` すること**。ブラウザが結果を受け取った直後に
 *   一覧を引き直しても、DB は既に終わった状態になっている
 */
export function createFinalizeRecorder(db: PrismaClient, p: RecorderParams): FinalizeRecorder {
  const taskId =
    typeof p.uploadTaskId === 'string' && p.uploadTaskId !== '' ? p.uploadTaskId : null;
  let active = false;

  async function record(event: UploadTaskServerEvent): Promise<void> {
    if (taskId === null) return;
    try {
      await applyUploadTaskEventById(db, taskId, event);
    } catch (err) {
      logger.warn('uploadTasks', 'Failed to record finalize progress', {
        taskId,
        event: event.type,
        err
      });
    }
  }

  return {
    async start() {
      if (taskId === null || !p.userId) return;
      try {
        const task = await db.uploadTask.findUnique({
          where: { id: taskId },
          select: { userId: true, contentId: true }
        });
        if (!task || task.userId !== p.userId) return;
        if (task.contentId !== null && task.contentId !== p.contentId) return;
        // 追加では作品がアップロードの後に決まるので、ここで結ぶ
        if (task.contentId === null) {
          await db.uploadTask.update({ where: { id: taskId }, data: { contentId: p.contentId } });
          invalidateBusyContents();
        }
        active = true;
        await record({ type: 'finalize_started' });
      } catch (err) {
        active = false;
        logger.warn('uploadTasks', 'Failed to start recording finalize progress', { taskId, err });
      }
    },
    async succeed(bookmarkResult) {
      if (!active) return;
      await record(
        bookmarkResult
          ? { type: 'finalize_succeeded', bookmarkResult }
          : { type: 'finalize_succeeded' }
      );
    },
    async fail(message) {
      if (active) await record({ type: 'finalize_failed', message });
    }
  };
}

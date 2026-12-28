import { uploadTasksApi, type CreateUploadTaskInput } from '../services/api/uploadTasksApi';
import type { UploadTaskClientEvent } from '../../server/helpers/uploadTasks/uploadTaskTypes';
import { logger } from '../utils/logger';

/**
 * アップロードの記録をサーバーへ送る係。
 *
 * - タスク（ジョブ id）ごとに直列化する。作成が終わる前にイベントが届くと 404 になるので待たせ、
 *   progress が追い越し合って古い値で上書きされるのも防ぐ
 * - 失敗は握る。記録が取れなくてもアップロード自体（キュー）は止めない
 * - イベントの送信は終わりを返す。取り消しで作品も消すときは cancelled が届いてから消す
 *   （サーバーの削除ガードが進行中の記録を見て 409 にするため）
 */
const tails = new Map<string, Promise<void>>();

function enqueue(id: string, label: string, run: () => Promise<void>): Promise<void> {
  const prev = tails.get(id) ?? Promise.resolve();
  const next = prev.then(run).catch((err: unknown) => {
    logger.warn('uploadTaskRecorder', `${label} の記録に失敗しました`, {
      id,
      error: err instanceof Error ? err.message : String(err)
    });
  });
  tails.set(id, next);
  // 後続が積まれていなければ片付ける（Map の肥大防止）
  void next.then(() => {
    if (tails.get(id) === next) tails.delete(id);
  });
  return next;
}

export function recordUploadTaskCreated(body: CreateUploadTaskInput): void {
  void enqueue(body.id, 'create', () => uploadTasksApi.createUploadTask(body));
}

/** 送信の終わりで解決する（失敗しても reject しない）。待つ必要が無ければ捨ててよい */
export function recordUploadTaskEvent(id: string, event: UploadTaskClientEvent): Promise<void> {
  return enqueue(id, event.type, () => uploadTasksApi.postUploadTaskEvent(id, event));
}

export function resetUploadTaskRecorderForTest(): void {
  tails.clear();
}

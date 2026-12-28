import { useCallback, useEffect, useRef, useState } from 'react';
import { uploadTasksApi } from '../../services/api/uploadTasksApi';
import { logger } from '../../utils/logger';
import type { UploadJob } from '../../contexts/uploadQueueJobs';
import {
  isTerminalUploadTaskStatus,
  type UploadTaskDto
} from '../../../server/helpers/uploadTasks/uploadTaskTypes';

/** 別の端末の行がある間の取り直しの間隔 */
export const ACTIVE_TASKS_POLL_MS = 10_000;

/** 失敗したジョブは記録も failed で確定しているので「動いているジョブ」に数えない */
function liveJobIds(jobs: UploadJob[]): Set<string> {
  return new Set(jobs.filter((j) => j.status !== 'failed').map((j) => j.id));
}

/**
 * サーバーの未終了のタスク（「別の端末で送信中」の行と、ローカルの行の付随情報）。
 * 次のときに取り直す:
 * - 開いたとき
 * - ローカルのジョブが消えた / 失敗に変わったとき（完了・取り消しはサーバーの記録が変わっている）
 * - 別の端末の未終了行がある間、10 秒ごと
 * `userId` は admin の絞り込み。
 */
export function useActiveUploadTasks(jobs: UploadJob[], userId?: string) {
  const [tasks, setTasks] = useState<UploadTaskDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  // 最後に出した要求だけを受け入れる
  const requestRef = useRef(0);
  const prevLiveRef = useRef<Set<string>>(new Set());

  const fetchTasks = useCallback(() => {
    const request = ++requestRef.current;
    const run = async () => {
      try {
        const res = await uploadTasksApi.listUploadTasks({ scope: 'active', userId });
        if (request !== requestRef.current) return;
        setTasks(res.tasks);
        setError(null);
      } catch (err) {
        if (request !== requestRef.current) return;
        logger.warn('uploadTasks', '進行中タスクの取得に失敗しました', { error: String(err) });
        setError(err instanceof Error ? err.message : '進行中タスクの取得に失敗しました');
      }
    };
    void run();
  }, [userId]);

  // 開いたとき・ユーザーの絞り込みが変わったとき
  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  // ローカルのジョブが消えた / 失敗に変わったとき
  const liveKey = [...liveJobIds(jobs)].join(',');
  useEffect(() => {
    const live = new Set(liveKey ? liveKey.split(',') : []);
    const gone = [...prevLiveRef.current].some((id) => !live.has(id));
    prevLiveRef.current = live;
    if (gone) fetchTasks();
  }, [liveKey, fetchTasks]);

  const localIds = new Set(jobs.map((j) => j.id));
  const hasRemote = tasks.some((t) => !localIds.has(t.id) && !isTerminalUploadTaskStatus(t.status));
  useEffect(() => {
    if (!hasRemote) return;
    const timer = setInterval(fetchTasks, ACTIVE_TASKS_POLL_MS);
    return () => clearInterval(timer);
  }, [hasRemote, fetchTasks]);

  return { tasks, error, reload: fetchTasks };
}

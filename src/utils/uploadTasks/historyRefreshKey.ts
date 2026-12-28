import type { UploadJob } from '../../contexts/uploadQueueJobs';
import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';

/**
 * 履歴を取り直す合図。進行中の何かが終わった（＝履歴へ移った）ときだけ値が変わる。
 *
 * 材料は「まだ終わっていないローカルのジョブ」と「サーバーの未終了行」の id の集合。
 * ローカルのジョブが消える・失敗に変わる・別の端末の行が消える、のどれでも集合が減る。
 * 進捗や一時停止では変わらないので、送信中に履歴を取り直し続けることはない。
 * ジョブが増えたときも変わるが、取り直しが 1 回余分に走るだけで害は無い。
 */
export function historyRefreshKey(jobs: UploadJob[], tasks: UploadTaskDto[]): string {
  const ids = new Set<string>();
  for (const job of jobs) {
    if (job.status !== 'failed') ids.add(job.id);
  }
  for (const task of tasks) ids.add(task.id);
  return [...ids].sort().join(',');
}

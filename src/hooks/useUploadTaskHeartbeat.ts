import { useEffect, useEffectEvent } from 'react';
import type { UploadJob } from '../contexts/uploadQueueJobs';
import { recordUploadTaskEvent } from '../contexts/uploadTaskRecorder';

export const UPLOAD_TASK_HEARTBEAT_MS = 30_000;

/**
 * 未終了のジョブがある間、30 秒ごとに「このブラウザはまだ生きている」と知らせる。
 * uploading のジョブは進捗率（progress。サーバーは適用時に heartbeatAt も更新する）、
 * それ以外は heartbeat を送る。
 * サーバーは heartbeat が途絶えた行を「応答なし」→ 放棄として扱う。
 * 失敗したジョブは記録上も failed で確定しているので送らない。
 */
export function useUploadTaskHeartbeat(jobs: UploadJob[]): void {
  // 間隔は据え置きで、送る瞬間の最新ジョブ（進捗）だけ読む
  const sendTick = useEffectEvent(() => {
    for (const j of jobs) {
      if (j.status === 'failed') continue;
      if (j.status === 'uploading') {
        recordUploadTaskEvent(j.id, { type: 'progress', progress: j.progress });
      } else {
        recordUploadTaskEvent(j.id, { type: 'heartbeat' });
      }
    }
  });

  // 進捗の更新で effect を作り直さないよう、顔ぶれ（id の並び）だけを鍵にする
  const activeKey = jobs
    .filter((j) => j.status !== 'failed')
    .map((j) => j.id)
    .join(',');

  useEffect(() => {
    if (!activeKey) return;
    const timer = setInterval(sendTick, UPLOAD_TASK_HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [activeKey]);
}

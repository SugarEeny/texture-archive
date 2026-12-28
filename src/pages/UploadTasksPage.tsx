import { useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { UploadJob } from '../contexts/UploadQueueContext';
import { useUploadQueue } from '../hooks/useUploadQueue';
import { useActiveUploadTasks } from '../hooks/uploadTasks/useActiveUploadTasks';
import { ActiveTaskSection } from '../components/uploadTasks/ActiveTaskSection';
import { HistorySection } from '../components/uploadTasks/HistorySection';
import { UserFilterSelect } from '../components/uploadTasks/UserFilterSelect';
import { historyRefreshKey } from '../utils/uploadTasks/historyRefreshKey';
import { FLUSH_PX_5 } from '@/utils/safeArea';

const NO_JOBS: UploadJob[] = [];

/**
 * アップロードタスク（承認済みデザイン案 A・縦積み 1 列）。
 * 上 = 進行中・要対応（このブラウザのキュー + サーバーの未終了行）/ 下 = 履歴（サーバーの記録）。
 *
 * 一般ユーザーは自分の分だけ（サーバーが userId を固定する）。admin はユーザーで絞り込める。
 */
export default function UploadTasksPage() {
  const { user, isAdmin } = useAuth();
  const queue = useUploadQueue();
  const [userId, setUserId] = useState<string | undefined>(undefined);
  // このブラウザのキューは自分のジョブ。admin が他人を選んでいる間は出さない
  const jobs = userId !== undefined && userId !== user?.id ? NO_JOBS : queue.jobs;
  const { tasks } = useActiveUploadTasks(jobs, userId);
  const refreshKey = useMemo(() => historyRefreshKey(jobs, tasks), [jobs, tasks]);

  return (
    <div className={`h-full overflow-y-auto py-4 sm:py-5 ${FLUSH_PX_5}`}>
      <div className='mx-auto max-w-5xl space-y-6 pb-6'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <div className='space-y-1'>
            <h1 className='text-lg font-semibold max-lg:sr-only'>アップロードタスク</h1>
            <p className='text-sm text-muted-foreground'>
              作品の追加・編集で送ったファイルの進行状況と履歴です。
            </p>
          </div>
          {isAdmin && <UserFilterSelect value={userId} onChange={setUserId} />}
        </div>

        <ActiveTaskSection
          jobs={jobs}
          tasks={tasks}
          showUser={isAdmin}
          localUsername={user?.username ?? null}
          queue={queue}
        />
        <HistorySection showUser={isAdmin} userId={userId} refreshKey={refreshKey} />
      </div>
    </div>
  );
}

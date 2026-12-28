import type { UploadJob } from '../../contexts/UploadQueueContext';

const ACTIVE_STATUSES: UploadJob['status'][] = ['uploading', 'finalizing'];

/** アクティブ（uploading/finalizing）を先頭に、同グループ内は作成順で並べる */
export function sortJobsForDisplay(jobs: UploadJob[]): UploadJob[] {
  return [...jobs].sort((a, b) => {
    const aActive = ACTIVE_STATUSES.includes(a.status);
    const bActive = ACTIVE_STATUSES.includes(b.status);
    if (aActive !== bActive) return aActive ? -1 : 1;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}

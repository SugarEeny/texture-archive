import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../../services/api/uploadTasksApi', () => ({
  uploadTasksApi: {
    listUploadTasks: vi.fn(),
    createUploadTask: vi.fn(),
    postUploadTaskEvent: vi.fn()
  }
}));

import { uploadTasksApi } from '../../services/api/uploadTasksApi';
import { useActiveUploadTasks, ACTIVE_TASKS_POLL_MS } from './useActiveUploadTasks';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';
import { createJob, type UploadJob } from '../../contexts/uploadQueueJobs';

const list = vi.mocked(uploadTasksApi.listUploadTasks);

function res(tasks: ReturnType<typeof createMockUploadTask>[]) {
  return {
    tasks,
    nextCursor: null,
    counts: { all: 0, completed: 0, failed: 0, cancelled: 0 },
    total: 0
  };
}
function job(over: Partial<UploadJob> = {}): UploadJob {
  return {
    ...createJob({ contentId: 1, contentTitle: 't', fileSlots: [], contentTypeId: null }),
    status: 'uploading',
    ...over
  };
}

beforeEach(() => {
  list.mockReset();
  list.mockResolvedValue(res([]));
});
afterEach(() => vi.useRealTimers());

describe('useActiveUploadTasks', () => {
  it('開いたときに未終了を取る', async () => {
    list.mockResolvedValue(res([createMockUploadTask({ id: 'r' })]));
    const { result } = renderHook(() => useActiveUploadTasks([]));
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ scope: 'active' }));
  });

  it('ローカルのジョブが消えたら取り直す。増えただけでは取り直さない', async () => {
    const a = job();
    const { rerender } = renderHook(({ jobs }) => useActiveUploadTasks(jobs), {
      initialProps: { jobs: [] as UploadJob[] }
    });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    rerender({ jobs: [a] });
    expect(list).toHaveBeenCalledTimes(1);
    rerender({ jobs: [] });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it('ジョブが failed に変わったときも取り直す。進捗の更新では取り直さない', async () => {
    const a = job();
    const { rerender } = renderHook(({ jobs }) => useActiveUploadTasks(jobs), {
      initialProps: { jobs: [a] }
    });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    rerender({ jobs: [{ ...a, progress: 50 }] });
    expect(list).toHaveBeenCalledTimes(1);
    rerender({ jobs: [{ ...a, status: 'failed' }] });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it('別の端末の未終了行がある間だけ 10 秒ごとに取り直す', async () => {
    // interval を fake timer で進めるため、最初から fake にする
    vi.useFakeTimers();
    list.mockResolvedValue(res([createMockUploadTask({ id: 'remote' })]));
    const { result } = renderHook(() => useActiveUploadTasks([]));
    await act(async () => {});
    expect(result.current.tasks).toHaveLength(1);
    list.mockClear();
    await act(async () => {
      vi.advanceTimersByTime(ACTIVE_TASKS_POLL_MS);
    });
    expect(list).toHaveBeenCalledTimes(1);
    // 行が無くなったら止まる
    list.mockResolvedValue(res([]));
    await act(async () => {
      vi.advanceTimersByTime(ACTIVE_TASKS_POLL_MS);
    });
    list.mockClear();
    await act(async () => {
      vi.advanceTimersByTime(ACTIVE_TASKS_POLL_MS * 3);
    });
    expect(list).not.toHaveBeenCalled();
  });

  it('ローカルのジョブの行しか無ければ定期的には取り直さない', async () => {
    const a = job();
    list.mockResolvedValue(res([createMockUploadTask({ id: a.id })]));
    vi.useFakeTimers();
    renderHook(() => useActiveUploadTasks([a]));
    await act(async () => {});
    expect(list).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(ACTIVE_TASKS_POLL_MS * 3);
    });
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('userId を渡すと絞り込んで取る', async () => {
    renderHook(() => useActiveUploadTasks([], 'u9'));
    await waitFor(() => expect(list).toHaveBeenCalledWith({ scope: 'active', userId: 'u9' }));
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';

vi.mock('../contexts/uploadTaskRecorder', () => ({
  recordUploadTaskEvent: vi.fn()
}));

import { recordUploadTaskEvent } from '../contexts/uploadTaskRecorder';
import { useUploadTaskHeartbeat, UPLOAD_TASK_HEARTBEAT_MS } from './useUploadTaskHeartbeat';
import type { UploadJob, UploadStatus } from '../contexts/uploadQueueJobs';

const record = vi.mocked(recordUploadTaskEvent);

function job(id: string, status: UploadStatus): UploadJob {
  return {
    id,
    contentId: 1,
    contentTitle: 't',
    fileSlots: [],
    contentTypeId: null,
    mode: 'create',
    status,
    progress: 0,
    error: null,
    createdAt: new Date()
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  record.mockClear();
});
afterEach(() => vi.useRealTimers());

describe('useUploadTaskHeartbeat', () => {
  it('未終了のジョブごとに 30 秒おきに heartbeat を送る', () => {
    renderHook(() => useUploadTaskHeartbeat([job('a', 'uploading'), job('b', 'paused')]));
    expect(record).not.toHaveBeenCalled();
    vi.advanceTimersByTime(UPLOAD_TASK_HEARTBEAT_MS);
    // uploading は heartbeat の代わりに progress を送る（サーバーは適用時に heartbeatAt も更新する）
    expect(record).toHaveBeenCalledWith('a', { type: 'progress', progress: 0 });
    expect(record).toHaveBeenCalledWith('b', { type: 'heartbeat' });
    vi.advanceTimersByTime(UPLOAD_TASK_HEARTBEAT_MS);
    expect(record).toHaveBeenCalledTimes(4);
  });

  it('uploading には最新の進捗を送り、それ以外は heartbeat', () => {
    const { rerender } = renderHook(({ jobs }) => useUploadTaskHeartbeat(jobs), {
      initialProps: { jobs: [{ ...job('a', 'uploading'), progress: 10 }, job('p', 'pending')] }
    });
    rerender({ jobs: [{ ...job('a', 'uploading'), progress: 63 }, job('p', 'pending')] });
    vi.advanceTimersByTime(UPLOAD_TASK_HEARTBEAT_MS);
    expect(record).toHaveBeenCalledWith('a', { type: 'progress', progress: 63 });
    expect(record).toHaveBeenCalledWith('p', { type: 'heartbeat' });
  });

  it('失敗したジョブとジョブが無いときは送らない', () => {
    renderHook(() => useUploadTaskHeartbeat([job('x', 'failed')]));
    renderHook(() => useUploadTaskHeartbeat([]));
    vi.advanceTimersByTime(UPLOAD_TASK_HEARTBEAT_MS * 2);
    expect(record).not.toHaveBeenCalled();
  });

  it('ジョブの顔ぶれが変わっても、進捗の更新だけでは間隔をやり直さない', () => {
    const { rerender } = renderHook(({ jobs }) => useUploadTaskHeartbeat(jobs), {
      initialProps: { jobs: [job('a', 'uploading')] }
    });
    vi.advanceTimersByTime(UPLOAD_TASK_HEARTBEAT_MS - 1000);
    rerender({ jobs: [{ ...job('a', 'uploading'), progress: 50 }] });
    vi.advanceTimersByTime(1000);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('アンマウントで止まる', () => {
    const { unmount } = renderHook(() => useUploadTaskHeartbeat([job('a', 'uploading')]));
    unmount();
    vi.advanceTimersByTime(UPLOAD_TASK_HEARTBEAT_MS * 2);
    expect(record).not.toHaveBeenCalled();
  });
});

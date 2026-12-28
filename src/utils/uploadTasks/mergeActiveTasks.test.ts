import { describe, it, expect } from 'vitest';
import { mergeActiveTasks, UPLOAD_TASK_STALE_MS } from './mergeActiveTasks';
import { createJob } from '../../contexts/uploadQueueJobs';
import type { UploadJob } from '../../contexts/uploadQueueJobs';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';

const NOW = Date.parse('2026-11-21T12:10:00.000Z');

function job(status: UploadJob['status'] = 'uploading'): UploadJob {
  return {
    ...createJob({ contentId: 1, contentTitle: 't', fileSlots: [], contentTypeId: null }),
    status
  };
}

describe('mergeActiveTasks', () => {
  it('同じ id がローカルにあればローカルの行（サーバーの行は付随情報として持つ）', () => {
    const j = job();
    const t = createMockUploadTask({ id: j.id });
    const rows = mergeActiveTasks([j], [t], NOW);
    expect(rows).toEqual([{ kind: 'local', job: j, task: t }]);
  });

  it('再選択待ちのジョブは awaiting_resume の行', () => {
    const rows = mergeActiveTasks([job('awaiting_resume')], [], NOW);
    expect(rows[0]).toMatchObject({ kind: 'awaiting_resume', task: null });
  });

  it('ローカルに無くサーバーで未終了なら別の端末の行（開始が新しい順）', () => {
    const rows = mergeActiveTasks(
      [],
      [
        createMockUploadTask({ id: 'old', startedAt: '2026-11-21T10:00:00.000Z' }),
        createMockUploadTask({
          id: 'new',
          startedAt: '2026-11-21T12:00:00.000Z',
          heartbeatAt: '2026-11-21T12:09:00.000Z'
        })
      ],
      NOW
    );
    expect(rows.map((r) => r.kind === 'remote' && r.task.id)).toEqual(['new', 'old']);
    expect(rows[0]).toMatchObject({ stale: false, minutesAgo: 1 });
  });

  it('heartbeat が 2 分以上前なら応答なし（ちょうど 2 分から）', () => {
    const at = (ms: number) => new Date(NOW - ms).toISOString();
    const rows = mergeActiveTasks(
      [],
      [
        createMockUploadTask({ id: 'a', heartbeatAt: at(UPLOAD_TASK_STALE_MS - 1) }),
        createMockUploadTask({ id: 'b', heartbeatAt: at(UPLOAD_TASK_STALE_MS) })
      ],
      NOW
    );
    const stale = Object.fromEntries(
      rows.map((r) => [r.kind === 'remote' ? r.task.id : '', r.kind === 'remote' && r.stale])
    );
    expect(stale).toEqual({ a: false, b: true });
  });

  it('サーバーで終了済みの行はローカルに無くても出さない', () => {
    const rows = mergeActiveTasks(
      [],
      [
        createMockUploadTask({ id: 'x', status: 'completed' }),
        createMockUploadTask({ id: 'y', status: 'failed' }),
        createMockUploadTask({ id: 'z', status: 'cancelled' })
      ],
      NOW
    );
    expect(rows).toEqual([]);
  });

  it('ローカルのジョブが先、リモートが後', () => {
    const j = job('pending');
    const rows = mergeActiveTasks([j], [createMockUploadTask({ id: 'r' })], NOW);
    expect(rows.map((r) => r.kind)).toEqual(['local', 'remote']);
  });
});

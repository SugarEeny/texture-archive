import { describe, expect, it } from 'vitest';
import { historyRefreshKey } from './historyRefreshKey';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';
import type { UploadJob } from '../../contexts/uploadQueueJobs';

function job(id: string, status: UploadJob['status']): UploadJob {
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
    createdAt: new Date(0)
  };
}

describe('historyRefreshKey', () => {
  it('ローカルのジョブが消えると変わる（完了して履歴へ移った）', () => {
    const before = historyRefreshKey([job('a', 'uploading'), job('b', 'pending')], []);
    const after = historyRefreshKey([job('b', 'uploading')], []);
    expect(after).not.toBe(before);
  });

  it('ローカルのジョブが失敗に変わると変わる', () => {
    const before = historyRefreshKey([job('a', 'finalizing')], []);
    const after = historyRefreshKey([job('a', 'failed')], []);
    expect(after).not.toBe(before);
  });

  it('別の端末の未終了行が消えると変わる', () => {
    const before = historyRefreshKey([], [createMockUploadTask({ id: 'r' })]);
    const after = historyRefreshKey([], []);
    expect(after).not.toBe(before);
  });

  it('進捗や状態の移り変わりだけでは変わらない', () => {
    const before = historyRefreshKey([job('a', 'uploading')], [createMockUploadTask({ id: 'a' })]);
    const after = historyRefreshKey(
      [{ ...job('a', 'paused'), progress: 40 }],
      [createMockUploadTask({ id: 'a', progress: 40 })]
    );
    expect(after).toBe(before);
  });

  it('並びが変わっても変わらない', () => {
    expect(historyRefreshKey([job('a', 'pending'), job('b', 'pending')], [])).toBe(
      historyRefreshKey([job('b', 'pending'), job('a', 'pending')], [])
    );
  });
});

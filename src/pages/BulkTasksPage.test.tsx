import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

// ComicInfoBulkTaskPanel.test.tsx と同じ作法: 外部依存（API / BackgroundTaskContext）だけモックし、
// パネルは実物を描く
const mockRefresh = vi.fn();
const mockCancel = vi.fn();
vi.mock('@/contexts/BackgroundTaskContext', () => ({
  useBackgroundTasks: () => ({ tasks: [], refresh: mockRefresh, cancel: mockCancel })
}));
vi.mock('@/services/api', () => ({
  api: {
    getComicInfoBulkStatus: vi.fn(),
    startComicInfoBulkWrite: vi.fn(),
    getDiffGroupScanStatus: vi.fn(),
    startDiffGroupScan: vi.fn()
  }
}));

import { api } from '@/services/api';
import BulkTasksPage from './BulkTasksPage';

beforeEach(() => {
  mockRefresh.mockReset();
  mockCancel.mockReset().mockResolvedValue(undefined);
  vi.mocked(api.getComicInfoBulkStatus).mockReset().mockResolvedValue({
    total: 7,
    pendingTotal: 4,
    alreadyWrittenTotal: 3,
    sampleTitles: []
  });
  vi.mocked(api.getDiffGroupScanStatus)
    .mockReset()
    .mockResolvedValue({ pending: 5, edited: 1, total: 6 });
});

describe('BulkTasksPage', () => {
  it('見出しと説明を出す', () => {
    render(<BulkTasksPage />);
    expect(screen.getByRole('heading', { name: '一括処理' })).toBeInTheDocument();
    expect(
      screen.getByText(
        '時間のかかる処理をまとめて実行します。進捗はヘッダーのバックグラウンドタスクに出ます。'
      )
    ).toBeInTheDocument();
  });

  it('登録表のカード（ComicInfo）を描く', async () => {
    render(<BulkTasksPage />);
    expect(await screen.findByText('ComicInfo.xml の一括書き込み')).toBeInTheDocument();
  });

  it('登録表のカードが 2 枚（ComicInfo + 差分グループ）並ぶ', async () => {
    render(<BulkTasksPage />);
    expect(await screen.findByText('ComicInfo.xml の一括書き込み')).toBeInTheDocument();
    expect(await screen.findByText('差分グループのスキャン')).toBeInTheDocument();
  });
});

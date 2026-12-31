import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Layers } from 'lucide-react';

const mockRefresh = vi.fn();
const mockCancel = vi.fn();
let mockTasks: TaskSnapshot[] = [];
vi.mock('@/contexts/BackgroundTaskContext', () => ({
  useBackgroundTasks: () => ({ tasks: mockTasks, refresh: mockRefresh, cancel: mockCancel })
}));
vi.mock('@/services/api', () => ({
  api: { getDiffGroupScanStatus: vi.fn(), startDiffGroupScan: vi.fn() }
}));

import { api } from '@/services/api';
import { DiffGroupBulkTaskPanel } from './DiffGroupBulkTaskPanel';
import type { DiffGroupScanStatus, TaskSnapshot } from '@/types/backgroundTasks';

// props に BulkTaskMeta を渡す実際の使われ方（bulkTaskRegistry 経由）を再現する
const testMeta = {
  label: '差分グループのスキャン',
  icon: Layers,
  description: '説明文'
};

const status = (over: Partial<DiffGroupScanStatus> = {}): DiffGroupScanStatus => ({
  pending: 12,
  edited: 3,
  total: 15,
  ...over
});

const runningTask: TaskSnapshot = {
  id: 'diff-group-scan',
  label: '差分グループのスキャン',
  status: 'running',
  done: 1,
  total: 12,
  steps: [],
  detail: null,
  startedAt: '2026-01-01T00:00:00.000Z',
  finishedAt: null,
  etaMs: null,
  failures: [],
  failureCount: 0,
  summary: null,
  counters: [],
  recent: []
};

beforeEach(() => {
  mockTasks = [];
  mockRefresh.mockReset();
  mockCancel.mockReset().mockResolvedValue(undefined);
  vi.mocked(api.getDiffGroupScanStatus).mockReset().mockResolvedValue(status());
  vi.mocked(api.startDiffGroupScan)
    .mockReset()
    .mockResolvedValue({ task: runningTask, targets: 12 });
});

describe('DiffGroupBulkTaskPanel', () => {
  it('件数が出る', async () => {
    render(<DiffGroupBulkTaskPanel {...testMeta} />);
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText(/手動修正済み 3 件 \/ 合計 15 件/)).toBeInTheDocument();
  });

  it('meta の title/description が BulkTaskCard の見出しに出る', async () => {
    render(<DiffGroupBulkTaskPanel {...testMeta} />);
    await screen.findByText('12');
    expect(screen.getByText('差分グループのスキャン')).toBeInTheDocument();
    expect(screen.getByText('説明文')).toBeInTheDocument();
  });

  it('チェックを入れると includeEdited が body に送られる', async () => {
    render(<DiffGroupBulkTaskPanel {...testMeta} />);
    await userEvent.click(await screen.findByLabelText('手動修正済みの家族も含める'));
    await userEvent.click(screen.getByRole('button', { name: 'スキャンを始める' }));

    expect(api.startDiffGroupScan).toHaveBeenCalledWith({ includeEdited: true });
  });

  it('チェックを入れなければ includeEdited: false で送られる', async () => {
    render(<DiffGroupBulkTaskPanel {...testMeta} />);
    await userEvent.click(await screen.findByRole('button', { name: 'スキャンを始める' }));

    expect(api.startDiffGroupScan).toHaveBeenCalledWith({ includeEdited: false });
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it('走行中はフッターが出て「走査を始める」は出さない', async () => {
    mockTasks = [runningTask];
    render(<DiffGroupBulkTaskPanel {...testMeta} />);

    expect(await screen.findByText('1 / 12')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '中断' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'スキャンを始める' })).not.toBeInTheDocument();
  });

  it('走行中に「中断」を押すと cancel API が呼ばれる', async () => {
    mockTasks = [runningTask];
    render(<DiffGroupBulkTaskPanel {...testMeta} />);

    await userEvent.click(await screen.findByRole('button', { name: '中断' }));
    await waitFor(() => expect(mockCancel).toHaveBeenCalledWith('diff-group-scan'));
  });

  it('対象が 0 件なら「走査を始める」が disabled', async () => {
    vi.mocked(api.getDiffGroupScanStatus).mockResolvedValue(status({ pending: 0, total: 0 }));
    render(<DiffGroupBulkTaskPanel {...testMeta} />);
    expect(await screen.findByRole('button', { name: 'スキャンを始める' })).toBeDisabled();
  });

  it('バッジ: 走行中は「実行中」', async () => {
    mockTasks = [runningTask];
    render(<DiffGroupBulkTaskPanel {...testMeta} />);
    expect(await screen.findByText('実行中')).toBeInTheDocument();
  });

  it('バッジ: 待機中で status があれば未計算件数', async () => {
    render(<DiffGroupBulkTaskPanel {...testMeta} />);
    expect(await screen.findByText('未計算 12 件')).toBeInTheDocument();
  });

  it('200 で対象 0 件なら「対象がありません」を出す', async () => {
    vi.mocked(api.startDiffGroupScan).mockResolvedValue({ task: null, targets: 0 });
    render(<DiffGroupBulkTaskPanel {...testMeta} />);
    await userEvent.click(await screen.findByRole('button', { name: 'スキャンを始める' }));

    expect(await screen.findByText('対象がありません')).toBeInTheDocument();
  });

  it('終了済みタスクがあれば直近の結果を出す', async () => {
    mockTasks = [
      {
        ...runningTask,
        status: 'succeeded',
        finishedAt: '2026-01-01T00:05:00.000Z',
        summary: '3 家族をスキャン（5 組）'
      }
    ];
    render(<DiffGroupBulkTaskPanel {...testMeta} />);

    expect(await screen.findByText('直近の実行')).toBeInTheDocument();
    expect(screen.getByText('3 家族をスキャン（5 組）')).toBeInTheDocument();
  });

  it('開始に失敗したら理由を出す', async () => {
    vi.mocked(api.startDiffGroupScan).mockRejectedValue(
      new Error('差分グループのスキャンは既に実行中です')
    );
    render(<DiffGroupBulkTaskPanel {...testMeta} />);
    await userEvent.click(await screen.findByRole('button', { name: 'スキャンを始める' }));

    expect(await screen.findByText('差分グループのスキャンは既に実行中です')).toBeInTheDocument();
  });
});

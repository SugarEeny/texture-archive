import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileCode } from 'lucide-react';

const mockRefresh = vi.fn();
const mockCancel = vi.fn();
let mockTasks: TaskSnapshot[] = [];
vi.mock('@/contexts/BackgroundTaskContext', () => ({
  useBackgroundTasks: () => ({ tasks: mockTasks, refresh: mockRefresh, cancel: mockCancel })
}));
vi.mock('@/services/api', () => ({
  api: { getComicInfoBulkStatus: vi.fn(), startComicInfoBulkWrite: vi.fn() }
}));

import { api } from '@/services/api';
import { ComicInfoBulkTaskPanel } from './ComicInfoBulkTaskPanel';
import type { ComicInfoBulkStatus, TaskSnapshot } from '@/types/backgroundTasks';

// props に BulkTaskMeta を渡す実際の使われ方（bulkTaskRegistry 経由）を再現する
const testMeta = {
  label: 'ComicInfo.xml の一括書き込み',
  icon: FileCode,
  description: '説明文'
};

const status = (over: Partial<ComicInfoBulkStatus> = {}): ComicInfoBulkStatus => ({
  total: 30,
  pendingTotal: 20,
  alreadyWrittenTotal: 10,
  sampleTitles: ['作品A', '作品B'],
  ...over
});

const runningTask: TaskSnapshot = {
  id: 'comic-info-bulk-write',
  label: 'ComicInfo の一括書き込み',
  status: 'running',
  done: 1,
  total: 20,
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
  vi.mocked(api.getComicInfoBulkStatus).mockReset().mockResolvedValue(status());
  vi.mocked(api.startComicInfoBulkWrite).mockReset().mockResolvedValue(runningTask);
});

describe('ComicInfoBulkTaskPanel', () => {
  it('件数と例示が出る', async () => {
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    expect(await screen.findByText('30')).toBeInTheDocument();
    expect(screen.getByText(/対象の cbz は/)).toBeInTheDocument();
    expect(screen.getByText(/例: 作品A、作品B/)).toBeInTheDocument();
  });

  it('meta の title/description が BulkTaskCard の見出しに出る', async () => {
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    await screen.findByText('30');
    expect(screen.getByText('ComicInfo.xml の一括書き込み')).toBeInTheDocument();
    expect(screen.getByText('説明文')).toBeInTheDocument();
  });

  it('status が null（取得失敗）なら件数行を出さない', async () => {
    vi.mocked(api.getComicInfoBulkStatus).mockRejectedValue(new Error('圏外'));
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    await waitFor(() => expect(api.getComicInfoBulkStatus).toHaveBeenCalled());
    expect(screen.queryByText(/対象の cbz は/)).not.toBeInTheDocument();
  });

  it('チェックの初期値は両方 OFF', async () => {
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    await screen.findByText('30');
    expect(
      screen.getByLabelText('他のツールが作った ComicInfo.xml も上書きする')
    ).not.toBeChecked();
    expect(screen.getByLabelText('まず 10 件だけ試す')).not.toBeChecked();
  });

  it('対象を「書き込み済みも見直す」に切り替えると使える件数が変わり、押せるようになる', async () => {
    vi.mocked(api.getComicInfoBulkStatus).mockResolvedValue(
      status({ total: 5, pendingTotal: 0, alreadyWrittenTotal: 5 })
    );
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    const button = await screen.findByRole('button', { name: '書き込みを始める' });
    expect(button).toBeDisabled(); // 既定は pending。未書き込みが 0 件

    await userEvent.click(screen.getByText('書き込み済みも見直す'));
    expect(button).not.toBeDisabled();
  });

  it('対象の cbz が 0 件なら「書き込みを始める」が disabled', async () => {
    vi.mocked(api.getComicInfoBulkStatus).mockResolvedValue(
      status({ total: 0, pendingTotal: 0, alreadyWrittenTotal: 0 })
    );
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    expect(await screen.findByRole('button', { name: '書き込みを始める' })).toBeDisabled();
  });

  it('「書き込みを始める」で api が正しい body で呼ばれる', async () => {
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    await userEvent.click(await screen.findByRole('button', { name: '書き込みを始める' }));

    expect(api.startComicInfoBulkWrite).toHaveBeenCalledWith({
      mode: 'pending',
      overwriteForeign: false
    });
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it('走行中は進捗と「中断」を出し、「書き込みを始める」は出さない', async () => {
    mockTasks = [runningTask];
    render(<ComicInfoBulkTaskPanel {...testMeta} />);

    expect(await screen.findByText(/ヘッダーのバックグラウンドタスク/)).toBeInTheDocument();
    expect(screen.getByText('1 / 20')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '中断' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '書き込みを始める' })).not.toBeInTheDocument();
  });

  it('走行中に「中断」を押すと cancel API が呼ばれる', async () => {
    mockTasks = [runningTask];
    render(<ComicInfoBulkTaskPanel {...testMeta} />);

    await userEvent.click(await screen.findByRole('button', { name: '中断' }));
    await waitFor(() => expect(mockCancel).toHaveBeenCalledWith('comic-info-bulk-write'));
  });

  it('バッジ: 走行中は「実行中」', async () => {
    mockTasks = [runningTask];
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    expect(await screen.findByText('実行中')).toBeInTheDocument();
  });

  it('バッジ: 待機中で status があれば未書き込み件数', async () => {
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    expect(await screen.findByText('未書き込み 20 件')).toBeInTheDocument();
  });

  it('バッジ: status が null なら出さない', async () => {
    vi.mocked(api.getComicInfoBulkStatus).mockRejectedValue(new Error('圏外'));
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    await waitFor(() => expect(api.getComicInfoBulkStatus).toHaveBeenCalled());
    expect(screen.queryByText(/未書き込み|実行中/)).not.toBeInTheDocument();
  });

  it('終了済みタスクがあれば直近の結果を出す', async () => {
    mockTasks = [
      {
        ...runningTask,
        status: 'succeeded',
        finishedAt: '2026-01-01T00:05:00.000Z',
        summary: '12 件書き込み'
      }
    ];
    render(<ComicInfoBulkTaskPanel {...testMeta} />);

    expect(await screen.findByText('直近の実行')).toBeInTheDocument();
    expect(screen.getByText('12 件書き込み')).toBeInTheDocument();
  });

  it('開始に失敗したら理由（409 想定）を出す', async () => {
    vi.mocked(api.startComicInfoBulkWrite).mockRejectedValue(
      new Error('他の書き込み処理が進行中です。しばらくして再度お試しください。')
    );
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    await userEvent.click(await screen.findByRole('button', { name: '書き込みを始める' }));

    expect(
      await screen.findByText('他の書き込み処理が進行中です。しばらくして再度お試しください。')
    ).toBeInTheDocument();
  });

  it('「まず N 件だけ試す」を ON にすると件数の入力欄が出て、値が body に載る', async () => {
    render(<ComicInfoBulkTaskPanel {...testMeta} />);
    await userEvent.click(await screen.findByLabelText('まず 10 件だけ試す'));

    const input = screen.getByLabelText('試す件数');
    await userEvent.clear(input);
    await userEvent.type(input, '3');

    await userEvent.click(screen.getByRole('button', { name: '書き込みを始める' }));
    expect(api.startComicInfoBulkWrite).toHaveBeenCalledWith({
      mode: 'pending',
      overwriteForeign: false,
      limit: 3
    });
  });
});

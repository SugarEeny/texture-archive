import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { TaskSnapshot } from '../types/backgroundTasks';

vi.mock('../services/api/inboxApplyApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api/inboxApplyApi')>();
  return { ...actual, inboxApplyApi: { getApplyPlan: vi.fn(), startApply: vi.fn() } };
});
vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({ platforms: [{ id: '3', name: 'サイトA', type: 'purchase' as const }] })
}));

const mockRefresh = vi.fn();
const mockCancel = vi.fn();
let mockTasks: TaskSnapshot[] = [];
vi.mock('../contexts/BackgroundTaskContext', () => ({
  useBackgroundTasks: () => ({ tasks: mockTasks, refresh: mockRefresh, cancel: mockCancel })
}));

import { inboxApplyApi } from '../services/api/inboxApplyApi';
import InboxApplyPage from './InboxApplyPage';

const mockPlan = vi.mocked(inboxApplyApi.getApplyPlan);
const mockStart = vi.mocked(inboxApplyApi.startApply);

function planRow(id: number) {
  return {
    collectedId: id,
    contentId: id * 10,
    collectedTitle: `採録${id}`,
    contentTitle: `作品${id}`,
    changes: [{ key: 'paid' as const, value: '1188 JPY', replaces: false }],
    notes: [],
    skipped: null
  };
}

function makeTask(over: Partial<TaskSnapshot> = {}): TaskSnapshot {
  return {
    id: 'inbox-apply',
    label: '採録の一括反映',
    status: 'running',
    done: 1,
    total: 2,
    steps: [],
    detail: null,
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: null,
    etaMs: null,
    failures: [],
    failureCount: 0,
    summary: null,
    counters: [],
    recent: [],
    ...over
  };
}

beforeEach(() => {
  mockPlan.mockReset();
  mockStart.mockReset();
  mockRefresh.mockReset();
  mockCancel.mockReset();
  mockTasks = [];
  mockPlan.mockResolvedValue({ total: 2, offset: 0, rows: [planRow(1), planRow(2)] });
  mockStart.mockResolvedValue({ taskId: 't1' });
});

function renderPage() {
  return render(
    <MemoryRouter>
      <InboxApplyPage />
    </MemoryRouter>
  );
}

describe('InboxApplyPage', () => {
  it('左右2列で設定とプレビューが出る', async () => {
    renderPage();
    await waitFor(() => expect(mockPlan).toHaveBeenCalled());
    expect(screen.getByText('対象')).toBeInTheDocument();
    expect(screen.getByText('反映する項目')).toBeInTheDocument();
    expect(screen.getByText('モード')).toBeInTheDocument();
    expect(screen.getByTestId('plan-summary')).toBeInTheDocument();
  });

  it('要確認（旧・鍵の突き合わせ）の段は無い', async () => {
    renderPage();
    await waitFor(() => expect(mockPlan).toHaveBeenCalled());
    expect(screen.queryByText('要確認')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'どれも違う' })).not.toBeInTheDocument();
  });

  it('対象の切り替えで計画を取り直す', async () => {
    renderPage();
    await waitFor(() => expect(mockPlan).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByText('買った事実がまだ作品に入っていないものだけ'));

    await waitFor(() =>
      expect(mockPlan).toHaveBeenLastCalledWith(
        expect.objectContaining({ filter: { unimportedPurchaseOnly: true } })
      )
    );
  });

  it('上書きにするとバックアップのチェックが必須（disabled）になる', async () => {
    renderPage();
    await waitFor(() => expect(mockPlan).toHaveBeenCalled());

    await userEvent.click(screen.getByText('既にある値も置き換える'));

    const backup = screen.getByRole('checkbox', { name: '実行前にデータベースをバックアップする' });
    expect(backup).toBeChecked();
    expect(backup).toBeDisabled();
  });

  it('適用で filter・options・backup をそのまま送り、実行中の表示に切り替わる', async () => {
    renderPage();
    await waitFor(() => expect(mockPlan).toHaveBeenCalled());

    await userEvent.click(screen.getByRole('button', { name: /件に適用する/ }));

    await waitFor(() =>
      expect(mockStart).toHaveBeenCalledWith({
        filter: {},
        options: { fields: expect.objectContaining({ title: true }), overwrite: false },
        backup: true
      })
    );
    expect(mockRefresh).toHaveBeenCalled();
    expect(await screen.findByText('実行中')).toBeInTheDocument();
  });

  it('実行中パネルに件数を出し、中断を押すと cancel を呼ぶ', async () => {
    mockTasks = [makeTask({ done: 1, total: 2 })];
    renderPage();

    expect(await screen.findByText('実行中')).toBeInTheDocument();
    expect(screen.getByText('/ 2 件')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '中断' }));
    expect(mockCancel).toHaveBeenCalledWith('inbox-apply');
  });

  it('完了パネルにスキップの理由を出す', async () => {
    mockTasks = [
      makeTask({
        status: 'succeeded',
        done: 2,
        finishedAt: '2026-01-01T00:00:10.000Z',
        counters: [
          { key: 'applied', label: '適用', count: 1 },
          { key: 'skipped', label: 'スキップ', count: 1 },
          { key: 'skip:入れるものがありません', label: '入れるものがありません', count: 1 }
        ]
      })
    ];
    renderPage();

    expect(await screen.findByText('完了')).toBeInTheDocument();
    expect(screen.getByText('入れるものがありません')).toBeInTheDocument();
  });

  it('「もう一度設定する」を押すと設定の表示へ戻り、計画を取り直す', async () => {
    mockTasks = [
      makeTask({ status: 'succeeded', done: 2, finishedAt: '2026-01-01T00:00:10.000Z' })
    ];
    renderPage();
    await screen.findByText('完了');
    mockPlan.mockClear();

    await userEvent.click(screen.getByRole('button', { name: 'もう一度設定する' }));

    expect(screen.getByText('対象')).toBeInTheDocument();
    await waitFor(() => expect(mockPlan).toHaveBeenCalled());
  });
});

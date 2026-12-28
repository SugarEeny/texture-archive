import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DashboardFormDialog } from './DashboardFormDialog';
import { ensureDashboardsLoaded, resetDashboardsStoreForTest } from '../../utils/dashboardsStore';
import { api } from '../../services/api';
import { EMPTY_DASHBOARD_BODY } from '../../types/dashboard';
import type { DashboardDetail, DashboardSummary } from '../../types/dashboard';

// モックは外部依存（API）だけ。dashboardsStore は実物を通す（楽観更新まで含めて検証したいため）
vi.mock('../../services/api', () => ({
  api: {
    getDashboards: vi.fn(),
    createDashboard: vi.fn(),
    patchDashboard: vi.fn(),
    deleteDashboard: vi.fn(),
    reorderDashboards: vi.fn()
  }
}));

const mockApi = vi.mocked(api);

function summary(over: Partial<DashboardSummary> & { id: string }): DashboardSummary {
  return {
    name: `ダッシュボード${over.id}`,
    icon: 'list-filter',
    isPublic: false,
    sortOrder: 0,
    cols: 24,
    fitMode: 'scroll',
    rowHeight: 40,
    rows: 16,
    allowOverlap: false,
    isOwner: true,
    ownerName: 'me',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over
  };
}

function detail(over: Partial<DashboardSummary> & { id: string }): DashboardDetail {
  return { ...summary(over), body: EMPTY_DASHBOARD_BODY };
}

// Radix の Switch / DropdownMenu は pointerdown で動くため userEvent を使う
const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

beforeEach(() => {
  vi.clearAllMocks();
  resetDashboardsStoreForTest();
  mockApi.getDashboards.mockResolvedValue([]);
  mockApi.createDashboard.mockResolvedValue(detail({ id: 'new-1' }));
  mockApi.patchDashboard.mockImplementation((id, patch) =>
    Promise.resolve(summary({ id, ...patch }))
  );
});

describe('DashboardFormDialog', () => {
  it('新規作成後の遷移（onCreated）は、ダイアログの履歴を巻き戻した後に呼ぶ', async () => {
    // 先に遷移すると、後から来る巻き戻しの go が遷移先を打ち消す
    window.history.pushState({}, '');
    const depthAtCreated: number[] = [];
    const onCreated = vi.fn(() => {
      depthAtCreated.push(
        (window.history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0
      );
    });
    const user = setupUser();
    render(<DashboardFormDialog open onOpenChange={vi.fn()} onCreated={onCreated} />);

    await user.type(screen.getByLabelText('ダッシュボード名'), '新しい板');
    await user.click(screen.getByRole('button', { name: '作成' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('new-1'));
    expect(depthAtCreated).toEqual([0]);
  });

  it('新規作成では入力した名前・アイコン・公開設定で createDashboard を呼ぶ', async () => {
    const user = setupUser();
    const onCreated = vi.fn();
    const onOpenChange = vi.fn();
    render(<DashboardFormDialog open onOpenChange={onOpenChange} onCreated={onCreated} />);

    await user.type(screen.getByLabelText('ダッシュボード名'), '新しい板');
    await user.click(screen.getByRole('radio', { name: '星' }));
    await user.click(screen.getByRole('switch'));
    await user.click(screen.getByRole('button', { name: '作成' }));

    await waitFor(() =>
      expect(mockApi.createDashboard).toHaveBeenCalledWith({
        name: '新しい板',
        icon: 'star',
        isPublic: true
      })
    );
    // 作成後は呼び出し側がそのダッシュボードへ遷移できるように新しい ID を渡す
    expect(onCreated).toHaveBeenCalledWith('new-1');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('リネームでは patchDashboardMeta 経由で PATCH を呼ぶ', async () => {
    const user = setupUser();
    const target = summary({ id: 'd1', name: '旧名' });
    mockApi.getDashboards.mockResolvedValue([target]);
    // patchDashboardMeta は一覧に載っている行しか更新しないので、先にストアを読み込ませる
    await ensureDashboardsLoaded();
    const onOpenChange = vi.fn();
    render(<DashboardFormDialog open onOpenChange={onOpenChange} dashboard={target} />);

    const input = screen.getByLabelText('ダッシュボード名');
    expect(input).toHaveValue('旧名');
    await user.clear(input);
    await user.type(input, '新名');
    await user.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() =>
      expect(mockApi.patchDashboard).toHaveBeenCalledWith('d1', {
        name: '新名',
        icon: 'list-filter',
        isPublic: false
      })
    );
    expect(mockApi.createDashboard).not.toHaveBeenCalled();
  });

  it('名前が空のままでは保存できない', async () => {
    render(<DashboardFormDialog open onOpenChange={vi.fn()} />);

    expect(screen.getByRole('button', { name: '作成' })).toBeDisabled();
  });

  it('保存に失敗したらダイアログを閉じずにエラーを出す', async () => {
    const user = setupUser();
    mockApi.createDashboard.mockRejectedValue(new Error('boom'));
    const onOpenChange = vi.fn();
    const onCreated = vi.fn();
    render(<DashboardFormDialog open onOpenChange={onOpenChange} onCreated={onCreated} />);

    await user.type(screen.getByLabelText('ダッシュボード名'), '新しい板');
    await user.click(screen.getByRole('button', { name: '作成' }));

    expect(await screen.findByText('ダッシュボードの作成に失敗しました')).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });
});

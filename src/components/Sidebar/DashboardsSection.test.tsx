import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DashboardsSection } from './DashboardsSection';
import { resetDashboardsStoreForTest } from '../../utils/dashboardsStore';
import { api } from '../../services/api';
import {
  DEFAULT_SHARED_VISIBILITY,
  resetSharedVisibilitySettingForTest
} from '../../utils/sharedVisibilitySettingStore';
import { EMPTY_DASHBOARD_BODY } from '../../types/dashboard';
import type { DashboardDetail, DashboardSummary } from '../../types/dashboard';

// モックは外部依存（API）だけ。dashboardsStore は実物を通す
vi.mock('../../services/api', () => ({
  api: {
    getDashboards: vi.fn(),
    createDashboard: vi.fn(),
    patchDashboard: vi.fn(),
    deleteDashboard: vi.fn(),
    reorderDashboards: vi.fn(),
    getSharedVisibilitySetting: vi.fn()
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

// サーバーが返す順は保証しない前提で、自分のもの（sortOrder 順）と他人の公開を混ぜておく
const LIST: DashboardSummary[] = [
  summary({ id: 'o1', name: '他人の板', isOwner: false, ownerName: 'other', isPublic: true }),
  summary({ id: 'd2', name: '仕事', sortOrder: 1 }),
  summary({ id: 'd1', name: '趣味', sortOrder: 0, isPublic: true })
];

// Radix の DropdownMenu は pointerdown で開くため userEvent を使う
const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

function renderSection(activeId?: string) {
  const onNavigate = vi.fn();
  const view = render(<DashboardsSection activeId={activeId} onNavigate={onNavigate} />);
  return { onNavigate, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetDashboardsStoreForTest();
  resetSharedVisibilitySettingForTest();
  mockApi.getSharedVisibilitySetting.mockResolvedValue(DEFAULT_SHARED_VISIBILITY);
  mockApi.getDashboards.mockResolvedValue(LIST);
  mockApi.createDashboard.mockResolvedValue(detail({ id: 'new-1' }));
  mockApi.patchDashboard.mockImplementation((id, patch) =>
    Promise.resolve(summary({ id, ...patch }))
  );
  mockApi.deleteDashboard.mockResolvedValue(undefined);
});

describe('DashboardsSection', () => {
  it('自分のものを sortOrder 順で先に、他ユーザーの公開を後に並べる', async () => {
    renderSection();

    await screen.findByText('趣味');
    const rows = screen.getAllByTestId('dashboard-nav-group').map((el) => el.textContent);
    expect(rows).toEqual(['趣味', '仕事', '他人の板other']);
  });

  it('設定がオフなら他人の公開ダッシュボードと見出しを出さない（自分の分は残る）', async () => {
    mockApi.getSharedVisibilitySetting.mockResolvedValue({
      ...DEFAULT_SHARED_VISIBILITY,
      dashboards: false
    });
    renderSection();

    await screen.findByText('趣味');
    await waitFor(() => expect(mockApi.getSharedVisibilitySetting).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('他人の板')).not.toBeInTheDocument());
    expect(screen.queryByText('他のユーザーの公開ダッシュボード')).not.toBeInTheDocument();
    expect(screen.getByText('仕事')).toBeInTheDocument();
  });

  it('他ユーザーの公開ダッシュボードには作成者名を添え、操作メニューを出さない', async () => {
    renderSection();

    expect(await screen.findByText('other')).toBeInTheDocument();
    expect(screen.queryByLabelText('他人の板 の操作')).not.toBeInTheDocument();
    expect(screen.getByLabelText('仕事 の操作')).toBeInTheDocument();
  });

  it('自分の公開中のダッシュボードには公開の印を出す', async () => {
    renderSection();

    await screen.findByText('趣味');
    // 「趣味」だけ isPublic: true。他人の板は所有者名で足りるので印は出さない
    const marks = screen.getAllByLabelText('公開中');
    expect(marks).toHaveLength(1);
    expect(marks[0].closest('[data-testid="dashboard-nav-group"]')).toHaveTextContent('趣味');
  });

  // 未取得（null）と 0 件は区別する。取得前に空の見出しや追加行がちらつかないようにする
  it('一覧が未取得のうちは何も描かない', () => {
    mockApi.getDashboards.mockReturnValue(new Promise(() => {}));
    const { container } = renderSection();

    expect(container).toBeEmptyDOMElement();
  });

  it('行を押すとそのダッシュボードへ遷移する', async () => {
    const { onNavigate } = renderSection();

    (await screen.findByText('仕事')).click();

    expect(onNavigate).toHaveBeenCalledWith('d2');
  });

  it('開いているダッシュボードの行に aria-current が付く', async () => {
    renderSection('d2');

    expect((await screen.findByText('仕事')).closest('button')).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByText('趣味').closest('button')).not.toHaveAttribute('aria-current');
  });

  it('「新しいダッシュボード」で作成ダイアログを開き、作成後にそこへ遷移する', async () => {
    const user = setupUser();
    const { onNavigate } = renderSection();

    await user.click(await screen.findByText('新しいダッシュボード'));
    const input = await screen.findByLabelText('ダッシュボード名');
    await user.type(input, '新しい板');
    await user.click(screen.getByRole('button', { name: '作成' }));

    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('new-1'));
  });

  it('メニューの「名前を変更」で編集ダイアログを開く', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '仕事 の操作' }));
    await user.click(await screen.findByText('名前を変更'));

    expect(await screen.findByLabelText('ダッシュボード名')).toHaveValue('仕事');
  });

  it('メニューから公開を切り替える', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '仕事 の操作' }));
    await user.click(await screen.findByText('公開する'));

    await waitFor(() =>
      expect(mockApi.patchDashboard).toHaveBeenCalledWith('d2', {
        isPublic: true
      })
    );
  });

  // 削除は取り消せない（ゴミ箱が無い）ので、必ず確認を挟む
  it('削除は確認してから実行する', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '仕事 の操作' }));
    await user.click(await screen.findByText('削除'));
    expect(mockApi.deleteDashboard).not.toHaveBeenCalled();

    await user.click(await screen.findByRole('button', { name: '削除する' }));

    await waitFor(() => expect(mockApi.deleteDashboard).toHaveBeenCalledWith('d2'));
  });
});

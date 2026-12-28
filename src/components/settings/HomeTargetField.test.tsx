import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HomeTargetField } from './HomeTargetField';
import { resetDashboardsStoreForTest } from '../../utils/dashboardsStore';
import { resetHomeSettingForTest } from '../../utils/homeSettingStore';
import { createMockDashboardSummary } from '../../test-utils/mockDashboard';
import { api } from '../../services/api';
import type { DashboardSummary } from '../../types/dashboard';

// モックは外部依存（API）だけ。dashboardsStore / homeSettingStore は実物を通す
vi.mock('../../services/api', () => ({
  api: { getDashboards: vi.fn(), getHomeSetting: vi.fn(), putHomeSetting: vi.fn() }
}));

const mockApi = vi.mocked(api);

// 他人の公開ダッシュボードを混ぜておく（選択肢に出てはいけない）
const LIST: DashboardSummary[] = [
  createMockDashboardSummary({ id: 'd1', name: '趣味', sortOrder: 0 }),
  createMockDashboardSummary({ id: 'd2', name: '仕事', sortOrder: 1 }),
  createMockDashboardSummary({
    id: 'o1',
    name: '他人の板',
    isOwner: false,
    ownerName: 'other',
    isPublic: true
  })
];

beforeEach(() => {
  resetDashboardsStoreForTest();
  resetHomeSettingForTest();
  vi.clearAllMocks();
  mockApi.getDashboards.mockResolvedValue(LIST);
  mockApi.getHomeSetting.mockResolvedValue({ kind: 'first-dashboard' });
  mockApi.putHomeSetting.mockImplementation(async (s) => s);
});

/** 選択肢が出そろうまで待つ */
async function renderField() {
  render(<HomeTargetField />);
  await screen.findByRole('radio', { name: 'すべての作品' });
}

describe('HomeTargetField', () => {
  it('すべての作品と自分のダッシュボードが選択肢になる（他人の公開分は出さない）', async () => {
    await renderField();
    expect(screen.getByRole('radio', { name: 'すべての作品' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '趣味' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '仕事' })).toBeInTheDocument();
    // 非公開に戻されると行き止まりになるため、他人の盤は選ばせない
    expect(screen.queryByRole('radio', { name: '他人の板' })).not.toBeInTheDocument();
  });

  it('先頭のダッシュボード（first-dashboard）では先頭の盤が選ばれて見える', async () => {
    await renderField();
    expect(screen.getByRole('radio', { name: '趣味' })).toBeChecked();
  });

  it('保存済みのダッシュボードが選ばれている', async () => {
    mockApi.getHomeSetting.mockResolvedValue({ kind: 'dashboard', dashboardId: 'd2' });
    await renderField();
    expect(screen.getByRole('radio', { name: '仕事' })).toBeChecked();
  });

  // 消えた盤を指したままでも、実際の着地先（先頭の盤）を選択として見せる
  it('保存済みの盤が消えていたら先頭の盤が選ばれて見える', async () => {
    mockApi.getHomeSetting.mockResolvedValue({ kind: 'dashboard', dashboardId: 'gone' });
    await renderField();
    expect(screen.getByRole('radio', { name: '趣味' })).toBeChecked();
  });

  it('すべての作品を選ぶと保存される', async () => {
    const user = userEvent.setup();
    await renderField();
    await user.click(screen.getByText('すべての作品'));

    await waitFor(() => expect(mockApi.putHomeSetting).toHaveBeenCalledWith({ kind: 'contents' }));
    expect(screen.getByRole('radio', { name: 'すべての作品' })).toBeChecked();
  });

  it('ダッシュボードを選ぶと ID 付きで保存される', async () => {
    const user = userEvent.setup();
    await renderField();
    await user.click(screen.getByText('仕事'));

    await waitFor(() =>
      expect(mockApi.putHomeSetting).toHaveBeenCalledWith({ kind: 'dashboard', dashboardId: 'd2' })
    );
  });

  it('ダッシュボードが0件なら「すべての作品」だけを出し、理由を添える', async () => {
    mockApi.getDashboards.mockResolvedValue([]);
    await renderField();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByText(/ダッシュボードがありません/)).toBeInTheDocument();
  });

  it('読み込み中は選択肢を出さない（未取得の値で一瞬別の選択に見せない）', () => {
    render(<HomeTargetField />);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.getByText('読み込み中...')).toBeInTheDocument();
  });

  // 「読み込み中...」のまま置くと、待たされているのか触れないのかが利用者に区別できない
  it('取得に失敗したら読み込み中のままにせず理由を出す', async () => {
    mockApi.getHomeSetting.mockRejectedValue(new Error('boom'));
    render(<HomeTargetField />);

    expect(await screen.findByText('ホームの表示先を読み込めませんでした')).toBeInTheDocument();
    expect(screen.queryByText('読み込み中...')).not.toBeInTheDocument();
  });

  it('ダッシュボード一覧の取得に失敗したときも同じ', async () => {
    mockApi.getDashboards.mockRejectedValue(new Error('boom'));
    render(<HomeTargetField />);

    expect(await screen.findByText('ホームの表示先を読み込めませんでした')).toBeInTheDocument();
  });
});

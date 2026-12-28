import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import HomeRedirect from './HomeRedirect';
import { resetDashboardsStoreForTest } from '../utils/dashboardsStore';
import { resetHomeSettingForTest } from '../utils/homeSettingStore';
import { createMockDashboardSummary } from '../test-utils/mockDashboard';
import { api } from '../services/api';
import type { DashboardSummary } from '../types/dashboard';

// モックは外部依存（API）だけ。ストアと解決ロジックは実物を通す
vi.mock('../services/api', () => ({
  api: { getDashboards: vi.fn(), getHomeSetting: vi.fn(), putHomeSetting: vi.fn() }
}));

const mockApi = vi.mocked(api);

const LIST: DashboardSummary[] = [
  createMockDashboardSummary({ id: 'd1', name: '趣味', sortOrder: 0 }),
  createMockDashboardSummary({ id: 'd2', name: '仕事', sortOrder: 1 })
];

function DashboardMarker() {
  const { dashboardId } = useParams<{ dashboardId: string }>();
  return <p>ダッシュボード:{dashboardId}</p>;
}

function renderHome() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path='/' element={<HomeRedirect />} />
        <Route path='/contents' element={<p>作品一覧</p>} />
        <Route path='/dashboard' element={<p>ダッシュボードの空状態</p>} />
        <Route path='/dashboard/:dashboardId' element={<DashboardMarker />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  resetDashboardsStoreForTest();
  resetHomeSettingForTest();
  vi.clearAllMocks();
  mockApi.getDashboards.mockResolvedValue(LIST);
  mockApi.getHomeSetting.mockResolvedValue({ kind: 'first-dashboard' });
});

describe('HomeRedirect', () => {
  // 設定を待たずに飛ばすと「一瞬 /contents に出てから戻る」形になる
  it('取得が終わるまでは待つ（どこにも飛ばさない）', () => {
    renderHome();
    expect(screen.getByRole('status', { name: '読み込み中' })).toBeInTheDocument();
    expect(screen.queryByText('作品一覧')).not.toBeInTheDocument();
    expect(screen.queryByText(/ダッシュボード/)).not.toBeInTheDocument();
  });

  it('first-dashboard なら自分の先頭ダッシュボードへ飛ぶ', async () => {
    renderHome();
    expect(await screen.findByText('ダッシュボード:d1')).toBeInTheDocument();
  });

  it('作品一覧を選んでいれば /contents へ飛ぶ', async () => {
    mockApi.getHomeSetting.mockResolvedValue({ kind: 'contents' });
    renderHome();
    expect(await screen.findByText('作品一覧')).toBeInTheDocument();
  });

  it('指定したダッシュボードへ飛ぶ', async () => {
    mockApi.getHomeSetting.mockResolvedValue({ kind: 'dashboard', dashboardId: 'd2' });
    renderHome();
    expect(await screen.findByText('ダッシュボード:d2')).toBeInTheDocument();
  });

  it('指定したダッシュボードが消えていたら先頭へ倒す', async () => {
    mockApi.getHomeSetting.mockResolvedValue({ kind: 'dashboard', dashboardId: 'gone' });
    renderHome();
    expect(await screen.findByText('ダッシュボード:d1')).toBeInTheDocument();
  });

  it('自分のダッシュボードが無ければ空状態へ倒す', async () => {
    mockApi.getDashboards.mockResolvedValue([]);
    renderHome();
    expect(await screen.findByText('ダッシュボードの空状態')).toBeInTheDocument();
  });

  // どちらのストアも失敗すると値が null のままで再取得も走らない。失敗を見ずに待つと
  // アプリの入口がリロードするまで固まる（`/` が静的 Navigate だった頃には無かった失敗モード）
  it('設定の取得に失敗したら作品一覧へ倒す（待ち続けない）', async () => {
    mockApi.getHomeSetting.mockRejectedValue(new Error('boom'));
    renderHome();
    expect(await screen.findByText('作品一覧')).toBeInTheDocument();
  });

  it('ダッシュボード一覧の取得に失敗したら作品一覧へ倒す', async () => {
    mockApi.getDashboards.mockRejectedValue(new Error('boom'));
    renderHome();
    expect(await screen.findByText('作品一覧')).toBeInTheDocument();
  });

  // /contents はこれらのストアに依存しないので、通信が落ちていても必ず開ける
  it('両方失敗しても作品一覧へ倒す', async () => {
    mockApi.getDashboards.mockRejectedValue(new Error('boom'));
    mockApi.getHomeSetting.mockRejectedValue(new Error('boom'));
    renderHome();
    expect(await screen.findByText('作品一覧')).toBeInTheDocument();
  });
});

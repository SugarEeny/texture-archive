import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../apiFetch';
import { dashboardApi } from './dashboardApi';
import type { DashboardDetail, DashboardSummary } from '../../types/dashboard';

const mockApiFetch = vi.mocked(apiFetch);

/** apiFetch の戻り値のうち、このクライアントが触る部分だけを持つ最小の Response */
function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as Response;
}

const summary: DashboardSummary = {
  id: 'dash-1',
  name: 'マイダッシュ',
  icon: 'layout-dashboard',
  isPublic: false,
  sortOrder: 0,
  cols: 24,
  fitMode: 'scroll',
  rowHeight: 40,
  rows: 16,
  allowOverlap: false,
  isOwner: true,
  ownerName: 'jin',
  createdAt: '2026-08-01T00:00:00.000Z',
  updatedAt: '2026-08-01T00:00:00.000Z'
};

const detail: DashboardDetail = { ...summary, body: { groups: [] } };

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('getDashboards', () => {
  it('一覧を GET する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse([summary]));

    await expect(dashboardApi.getDashboards()).resolves.toEqual([summary]);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/dashboards');
  });

  it('失敗したら日本語のメッセージで throw する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null, false, 500));

    await expect(dashboardApi.getDashboards()).rejects.toThrow(
      'ダッシュボードの取得に失敗しました'
    );
  });
});

describe('getDashboard', () => {
  it('1件を GET する（body 込み）', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(detail));

    await expect(dashboardApi.getDashboard('dash-1')).resolves.toEqual(detail);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/dashboards/dash-1');
  });

  it('失敗したら throw する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null, false, 404));

    await expect(dashboardApi.getDashboard('dash-1')).rejects.toThrow(
      'ダッシュボードの取得に失敗しました'
    );
  });
});

describe('createDashboard', () => {
  it('POST して作成された1件を返す', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(detail));

    await expect(dashboardApi.createDashboard({ name: 'マイダッシュ' })).resolves.toEqual(detail);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/dashboards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'マイダッシュ' })
    });
  });

  it('失敗したら throw する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null, false, 400));

    await expect(dashboardApi.createDashboard({ name: '' })).rejects.toThrow(
      'ダッシュボードの作成に失敗しました'
    );
  });
});

describe('putDashboard', () => {
  it('メタ + body を丸ごと PUT する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(detail));
    const input = { name: 'マイダッシュ', cols: 24 as const, body: { groups: [] } };

    await expect(dashboardApi.putDashboard('dash-1', input)).resolves.toEqual(detail);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/dashboards/dash-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
  });

  it('失敗したら throw する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null, false, 403));

    await expect(dashboardApi.putDashboard('dash-1', { name: 'x' })).rejects.toThrow(
      'ダッシュボードの保存に失敗しました'
    );
  });
});

describe('patchDashboard', () => {
  it('メタだけを PATCH して更新後のメタを返す', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse({ ...summary, isPublic: true }));

    await expect(dashboardApi.patchDashboard('dash-1', { isPublic: true })).resolves.toEqual({
      ...summary,
      isPublic: true
    });
    expect(mockApiFetch).toHaveBeenCalledWith('/api/dashboards/dash-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPublic: true })
    });
  });

  it('失敗したら throw する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null, false, 403));

    await expect(dashboardApi.patchDashboard('dash-1', { name: 'x' })).rejects.toThrow(
      'ダッシュボードの更新に失敗しました'
    );
  });
});

describe('deleteDashboard', () => {
  it('DELETE する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse({ success: true }));

    await expect(dashboardApi.deleteDashboard('dash-1')).resolves.toBeUndefined();
    expect(mockApiFetch).toHaveBeenCalledWith('/api/dashboards/dash-1', { method: 'DELETE' });
  });

  it('失敗したら throw する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null, false, 404));

    await expect(dashboardApi.deleteDashboard('dash-1')).rejects.toThrow(
      'ダッシュボードの削除に失敗しました'
    );
  });
});

describe('reorderDashboards', () => {
  // :id より前に置かれる固定パス。'order' という id と衝突しないことをここで固定する
  it('ID 配列を /order へ PUT する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse({ success: true }));

    await expect(dashboardApi.reorderDashboards(['b', 'a'])).resolves.toBeUndefined();
    expect(mockApiFetch).toHaveBeenCalledWith('/api/dashboards/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: ['b', 'a'] })
    });
  });

  it('失敗したら throw する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null, false, 500));

    await expect(dashboardApi.reorderDashboards(['a'])).rejects.toThrow(
      'ダッシュボードの並び替えに失敗しました'
    );
  });
});

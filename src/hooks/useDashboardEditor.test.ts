import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDashboardEditor } from './useDashboardEditor';
import {
  ensureDashboardsLoaded,
  getDashboardsSnapshot,
  resetDashboardsStoreForTest
} from '../utils/dashboardsStore';
import type { DashboardDetail } from '../types/dashboard';

vi.mock('../services/api', () => ({
  api: {
    putDashboard: vi.fn(),
    getDashboards: vi.fn().mockResolvedValue([])
  }
}));

import { api } from '../services/api';

function makeDashboard(over: Partial<DashboardDetail> = {}): DashboardDetail {
  return {
    id: 'd1',
    name: 'ホーム',
    icon: 'layout-dashboard',
    isPublic: false,
    sortOrder: 0,
    cols: 24,
    fitMode: 'scroll',
    rowHeight: 40,
    rows: 16,
    allowOverlap: false,
    isOwner: true,
    ownerName: 'わたし',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    body: { groups: [] },
    ...over
  };
}

/** 保存が返す最新メタは name などが確定した状態で戻ってくる（サーバーの正規化を模す） */
const echoSave = () => {
  vi.mocked(api.putDashboard).mockImplementation((id, input) =>
    Promise.resolve(makeDashboard({ id, ...input, updatedAt: '2026-02-02T00:00:00.000Z' }))
  );
};

describe('useDashboardEditor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetDashboardsStoreForTest();
    echoSave();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('update はローカルへ即座に反映する（手で並べた結果を待たせない）', () => {
    const dashboard = makeDashboard();
    const setDashboard = vi.fn();
    const { result } = renderHook(() => useDashboardEditor(dashboard, setDashboard));

    const next = { ...dashboard, name: '新しい名前' };
    act(() => result.current.update(next));

    expect(setDashboard).toHaveBeenCalledWith(next);
    expect(vi.mocked(api.putDashboard)).not.toHaveBeenCalled();
  });

  it('600ms 経つまでは保存しない', async () => {
    const dashboard = makeDashboard();
    const { result } = renderHook(() => useDashboardEditor(dashboard, vi.fn()));

    act(() => result.current.update({ ...dashboard, name: 'A' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(599);
    });
    expect(vi.mocked(api.putDashboard)).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(vi.mocked(api.putDashboard)).toHaveBeenCalledTimes(1);
  });

  it('連続した update は1回の保存にまとめる（ドラッグ中は毎フレーム呼ばれる）', async () => {
    const dashboard = makeDashboard();
    const { result } = renderHook(() => useDashboardEditor(dashboard, vi.fn()));

    act(() => result.current.update({ ...dashboard, name: 'A' }));
    act(() => result.current.update({ ...dashboard, name: 'B' }));
    act(() => result.current.update({ ...dashboard, name: 'C' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(vi.mocked(api.putDashboard)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.putDashboard).mock.calls[0][1]).toMatchObject({ name: 'C' });
  });

  it('保存にはメタと body の両方を送る（PUT は丸ごと差し替えのため）', async () => {
    const dashboard = makeDashboard();
    const { result } = renderHook(() => useDashboardEditor(dashboard, vi.fn()));

    act(() => result.current.update({ ...dashboard, rows: 8 }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(vi.mocked(api.putDashboard)).toHaveBeenCalledWith('d1', {
      name: 'ホーム',
      icon: 'layout-dashboard',
      isPublic: false,
      cols: 24,
      fitMode: 'scroll',
      rowHeight: 40,
      rows: 8,
      allowOverlap: false,
      body: { groups: [] }
    });
  });

  it('「重なりを許可」も保存に送る（欠けるとサーバー既定値で false に戻されるため）', async () => {
    const dashboard = makeDashboard();
    const { result } = renderHook(() => useDashboardEditor(dashboard, vi.fn()));

    act(() => result.current.update({ ...dashboard, allowOverlap: true }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    // PUT は丸ごと差し替えなので、キーが欠けるとサーバーの zod が .default(false) で埋めてしまい、
    // ローカルでは効いているのにリロードすると必ず false へ戻る（実際に起きた不具合）
    expect(vi.mocked(api.putDashboard).mock.calls[0][1]).toMatchObject({ allowOverlap: true });
  });

  it('アンマウント時に保留中の変更を必ず送る（デバウンス待ちのまま離れて消えるのを防ぐ）', () => {
    const dashboard = makeDashboard();
    const { result, unmount } = renderHook(() => useDashboardEditor(dashboard, vi.fn()));

    act(() => result.current.update({ ...dashboard, name: 'A' }));
    unmount();

    expect(vi.mocked(api.putDashboard)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.putDashboard).mock.calls[0][1]).toMatchObject({ name: 'A' });
  });

  it('編集モードを閉じるときにも保留中の変更を送る', () => {
    const dashboard = makeDashboard();
    const { result } = renderHook(() => useDashboardEditor(dashboard, vi.fn()));

    act(() => result.current.setIsEditing(true));
    act(() => result.current.update({ ...dashboard, name: 'A' }));
    act(() => result.current.setIsEditing(false));

    expect(vi.mocked(api.putDashboard)).toHaveBeenCalledTimes(1);
  });

  it('保存に失敗してもローカルの編集は巻き戻さない（手で並べた結果が消えるため）', async () => {
    vi.mocked(api.putDashboard).mockRejectedValue(new Error('boom'));
    const dashboard = makeDashboard();
    const setDashboard = vi.fn();
    const { result } = renderHook(() => useDashboardEditor(dashboard, setDashboard));

    const next = { ...dashboard, name: 'A' };
    act(() => result.current.update(next));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(result.current.saveState).toBe('error');
    // 巻き戻すなら元の dashboard で setDashboard が呼ばれるはず。呼ばれていないことを見る
    expect(setDashboard).toHaveBeenCalledTimes(1);
    expect(setDashboard).toHaveBeenCalledWith(next);
  });

  it('retry() で失敗した内容を再送し、成功したら idle へ戻る', async () => {
    vi.mocked(api.putDashboard).mockRejectedValueOnce(new Error('boom'));
    const dashboard = makeDashboard();
    const { result } = renderHook(() => useDashboardEditor(dashboard, vi.fn()));

    act(() => result.current.update({ ...dashboard, name: 'A' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(result.current.saveState).toBe('error');

    echoSave();
    await act(async () => {
      result.current.retry();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(vi.mocked(api.putDashboard)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.putDashboard).mock.calls[1][1]).toMatchObject({ name: 'A' });
    expect(result.current.saveState).toBe('idle');
  });

  it('失敗していなければ retry() は何もしない', () => {
    const { result } = renderHook(() => useDashboardEditor(makeDashboard(), vi.fn()));
    act(() => result.current.retry());
    expect(vi.mocked(api.putDashboard)).not.toHaveBeenCalled();
  });

  it('自分のダッシュボードなら編集モードに入れる', () => {
    const { result } = renderHook(() => useDashboardEditor(makeDashboard(), vi.fn()));
    act(() => result.current.setIsEditing(true));
    expect(result.current.isEditing).toBe(true);
  });

  it('他人の公開ダッシュボードは編集モードに入れない（閲覧専用）', () => {
    const dashboard = makeDashboard({ isOwner: false });
    const { result } = renderHook(() => useDashboardEditor(dashboard, vi.fn()));
    act(() => result.current.setIsEditing(true));
    expect(result.current.isEditing).toBe(false);
  });

  it('dashboard が未取得（null）でも落ちない', () => {
    const { result } = renderHook(() => useDashboardEditor(null, vi.fn()));
    act(() => result.current.setIsEditing(true));
    expect(result.current.isEditing).toBe(false);
    expect(result.current.saveState).toBe('idle');
  });

  it('保存後の最新メタをサイドバーの一覧へ反映する', async () => {
    const dashboard = makeDashboard();
    const { body: _body, ...summary } = dashboard;
    vi.mocked(api.getDashboards).mockResolvedValue([summary]);
    await ensureDashboardsLoaded();

    const { result } = renderHook(() => useDashboardEditor(dashboard, vi.fn()));
    act(() => result.current.update({ ...dashboard, name: '新しい名前' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(getDashboardsSnapshot()?.[0].name).toBe('新しい名前');
    // 一覧は body を持たない
    expect(getDashboardsSnapshot()?.[0]).not.toHaveProperty('body');
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  subscribeDashboards,
  getDashboardsSnapshot,
  getDashboardsLoadFailed,
  ensureDashboardsLoaded,
  createDashboard,
  patchDashboardMeta,
  removeDashboard,
  reorderDashboards,
  applySummary,
  useDashboards,
  invalidateDashboards,
  resetDashboardsStoreForTest
} from './dashboardsStore';
import type { DashboardDetail, DashboardSummary } from '../types/dashboard';

vi.mock('../services/api', () => ({
  api: {
    getDashboards: vi.fn(),
    createDashboard: vi.fn(),
    patchDashboard: vi.fn(),
    deleteDashboard: vi.fn(),
    reorderDashboards: vi.fn()
  }
}));

const { api } = await import('../services/api');
const getMock = vi.mocked(api.getDashboards);
const createMock = vi.mocked(api.createDashboard);
const patchMock = vi.mocked(api.patchDashboard);
const deleteMock = vi.mocked(api.deleteDashboard);
const reorderMock = vi.mocked(api.reorderDashboards);

/** 一覧 DTO の最小形。テストで意味を持つのは id / isOwner / sortOrder だけ */
function makeSummary(over: Partial<DashboardSummary> = {}): DashboardSummary {
  return {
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
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...over
  };
}

const mine1 = makeSummary({ id: 'a', name: '自分A', sortOrder: 0 });
const mine2 = makeSummary({ id: 'b', name: '自分B', sortOrder: 1 });
const others = makeSummary({
  id: 'z',
  name: '他人の公開',
  isOwner: false,
  isPublic: true,
  ownerName: 'other',
  sortOrder: 0
});

beforeEach(() => {
  vi.clearAllMocks();
  resetDashboardsStoreForTest();
});

describe('dashboardsStore の取得', () => {
  it('取得前は null（「0件」と区別する）', () => {
    expect(getDashboardsSnapshot()).toBeNull();
  });

  it('0件を取得したら [] になる（null のままにしない）', async () => {
    getMock.mockResolvedValue([]);

    await ensureDashboardsLoaded();

    expect(getDashboardsSnapshot()).toEqual([]);
  });

  it('同時に呼んでも取得は1回だけ', async () => {
    getMock.mockResolvedValue([mine1]);

    await Promise.all([ensureDashboardsLoaded(), ensureDashboardsLoaded()]);

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getDashboardsSnapshot()).toEqual([mine1]);
  });

  it('取得済みなら通信しない', async () => {
    getMock.mockResolvedValue([mine1]);
    await ensureDashboardsLoaded();

    await ensureDashboardsLoaded();

    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('getSnapshot は同じ参照を返す（毎回作り直すと無限再レンダリングになる）', async () => {
    getMock.mockResolvedValue([mine1]);
    await ensureDashboardsLoaded();

    expect(getDashboardsSnapshot()).toBe(getDashboardsSnapshot());
  });

  it('取得すると購読者へ通知する', async () => {
    getMock.mockResolvedValue([mine1]);
    const listener = vi.fn();
    subscribeDashboards(listener);

    await ensureDashboardsLoaded();

    expect(listener).toHaveBeenCalled();
  });

  it('取得に失敗したらキャッシュを残さず次の呼び出しで再試行する', async () => {
    getMock.mockRejectedValueOnce(new Error('network'));
    await ensureDashboardsLoaded();
    expect(getDashboardsSnapshot()).toBeNull();

    getMock.mockResolvedValueOnce([mine1]);
    await ensureDashboardsLoaded();

    expect(getMock).toHaveBeenCalledTimes(2);
    expect(getDashboardsSnapshot()).toEqual([mine1]);
  });

  // 値は null のままなので、これが無いと待っている側は「未取得」と区別できない
  it('取得に失敗したら記録して購読者へ通知する（待っている側を待ち続けさせない）', async () => {
    const listener = vi.fn();
    subscribeDashboards(listener);
    getMock.mockRejectedValueOnce(new Error('network'));

    await ensureDashboardsLoaded();
    expect(getDashboardsLoadFailed()).toBe(true);
    expect(listener).toHaveBeenCalled();
  });

  it('取り直しの開始時に失敗の記録を降ろす', async () => {
    getMock.mockRejectedValueOnce(new Error('network'));
    await ensureDashboardsLoaded();
    expect(getDashboardsLoadFailed()).toBe(true);

    getMock.mockResolvedValueOnce([mine1]);
    await ensureDashboardsLoaded();
    expect(getDashboardsLoadFailed()).toBe(false);
  });

  it('invalidateDashboards の後は取り直す', async () => {
    getMock.mockResolvedValue([mine1]);
    await ensureDashboardsLoaded();

    invalidateDashboards();
    expect(getDashboardsSnapshot()).toBeNull();
    await ensureDashboardsLoaded();

    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('invalidateDashboards は購読者へ通知する（ユーザー切替時に再取得させる）', async () => {
    getMock.mockResolvedValue([mine1]);
    await ensureDashboardsLoaded();
    const listener = vi.fn();
    subscribeDashboards(listener);

    invalidateDashboards();

    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('useDashboards', () => {
  it('マウント時に取得し、取得前は null を返す', async () => {
    getMock.mockResolvedValue([mine1]);

    const { result } = renderHook(() => useDashboards());
    expect(result.current).toBeNull();

    await waitFor(() => expect(result.current).toEqual([mine1]));
  });

  it('表示中に無効化されたら取り直す（ユーザー切替）', async () => {
    getMock.mockResolvedValue([mine1]);
    const { result } = renderHook(() => useDashboards());
    await waitFor(() => expect(result.current).toEqual([mine1]));

    getMock.mockResolvedValue([mine2]);
    invalidateDashboards();

    await waitFor(() => expect(result.current).toEqual([mine2]));
  });

  it('複数のコンポーネントが読んでも取得は1回だけ', async () => {
    getMock.mockResolvedValue([mine1]);

    const first = renderHook(() => useDashboards());
    const second = renderHook(() => useDashboards());

    await waitFor(() => expect(first.result.current).toEqual([mine1]));
    expect(second.result.current).toEqual([mine1]);
    expect(getMock).toHaveBeenCalledTimes(1);
  });
});

describe('createDashboard', () => {
  const created: DashboardDetail = {
    ...makeSummary({ id: 'new', name: '新しい盤' }),
    body: { groups: [] }
  };

  it('作成できたら一覧の末尾へ足して作成結果を返す', async () => {
    getMock.mockResolvedValue([mine1]);
    await ensureDashboardsLoaded();
    createMock.mockResolvedValue(created);

    await expect(createDashboard({ name: '新しい盤' })).resolves.toEqual(created);

    expect(getDashboardsSnapshot()?.map((d) => d.id)).toEqual(['a', 'new']);
  });

  it('失敗したら例外を投げ、一覧は変わらない（id がサーバー採番なので楽観挿入しない）', async () => {
    getMock.mockResolvedValue([mine1]);
    await ensureDashboardsLoaded();
    createMock.mockRejectedValueOnce(new Error('network'));

    await expect(createDashboard({ name: '新しい盤' })).rejects.toThrow('network');
    expect(getDashboardsSnapshot()).toEqual([mine1]);
  });

  it('一覧が未取得なら足さない（次回取得でサーバーから入る）', async () => {
    createMock.mockResolvedValue(created);

    await createDashboard({ name: '新しい盤' });

    expect(getDashboardsSnapshot()).toBeNull();
  });
});

describe('patchDashboardMeta', () => {
  async function loadTwo(): Promise<void> {
    getMock.mockResolvedValue([mine1, mine2]);
    await ensureDashboardsLoaded();
  }

  it('PATCH の完了を待たずに先にストアへ反映する（サイドバーが即座に変わる）', async () => {
    await loadTwo();
    let resolvePatch: (v: DashboardSummary) => void = () => {};
    patchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePatch = resolve;
      })
    );

    const saving = patchDashboardMeta('a', { name: '改名した' });
    expect(getDashboardsSnapshot()?.[0].name).toBe('改名した');

    resolvePatch({ ...mine1, name: '改名した' });
    await saving;
  });

  it('成功したらサーバーが返したメタで確定する', async () => {
    await loadTwo();
    patchMock.mockResolvedValueOnce({
      ...mine1,
      name: '改名した',
      updatedAt: '2026-08-16T00:00:00.000Z'
    });

    await patchDashboardMeta('a', { name: '改名した' });

    expect(getDashboardsSnapshot()?.[0].updatedAt).toBe('2026-08-16T00:00:00.000Z');
    expect(patchMock).toHaveBeenCalledWith('a', { name: '改名した' });
  });

  it('失敗したらその行だけ元へ戻す（他の行の変更は巻き込まない）', async () => {
    await loadTwo();
    patchMock.mockRejectedValueOnce(new Error('network'));

    // 待っている間に別の行が更新されても、巻き戻すのは失敗した行だけ
    const saving = patchDashboardMeta('a', { name: '改名した' });
    applySummary({ ...mine2, name: '別で改名' });
    await saving;

    expect(getDashboardsSnapshot()).toEqual([mine1, { ...mine2, name: '別で改名' }]);
  });

  it('未取得 / 一覧に無い ID なら通信しない', async () => {
    await patchDashboardMeta('a', { name: 'x' });
    await loadTwo();
    await patchDashboardMeta('missing', { name: 'x' });

    expect(patchMock).not.toHaveBeenCalled();
  });
});

describe('removeDashboard', () => {
  async function loadThree(): Promise<void> {
    getMock.mockResolvedValue([mine1, mine2, others]);
    await ensureDashboardsLoaded();
  }

  it('DELETE の完了を待たずに一覧から消す', async () => {
    await loadThree();
    let resolveDelete: () => void = () => {};
    deleteMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDelete = () => resolve();
      })
    );

    const removing = removeDashboard('a');
    expect(getDashboardsSnapshot()?.map((d) => d.id)).toEqual(['b', 'z']);

    resolveDelete();
    await removing;
    expect(deleteMock).toHaveBeenCalledWith('a');
  });

  it('失敗したら元の位置へ戻す（末尾へ足し直さない）', async () => {
    await loadThree();
    deleteMock.mockRejectedValueOnce(new Error('network'));

    await removeDashboard('a');

    expect(getDashboardsSnapshot()).toEqual([mine1, mine2, others]);
  });

  it('他人の公開ダッシュボードは消さない（通信もしない）', async () => {
    await loadThree();

    await removeDashboard('z');

    expect(getDashboardsSnapshot()?.map((d) => d.id)).toEqual(['a', 'b', 'z']);
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it('未取得 / 一覧に無い ID なら通信しない', async () => {
    await removeDashboard('a');
    await loadThree();
    await removeDashboard('missing');

    expect(deleteMock).not.toHaveBeenCalled();
  });
});

describe('reorderDashboards', () => {
  async function loadThree(): Promise<void> {
    // 他人の公開ダッシュボードが自分のものの間に挟まっていても末尾へ寄せられることを見る
    getMock.mockResolvedValue([mine1, others, mine2]);
    await ensureDashboardsLoaded();
  }

  it('自分のものだけ並べ替え、他人の公開ダッシュボードは末尾に残す', async () => {
    await loadThree();
    reorderMock.mockResolvedValueOnce(undefined);

    await reorderDashboards(['b', 'a']);

    expect(getDashboardsSnapshot()?.map((d) => d.id)).toEqual(['b', 'a', 'z']);
    expect(reorderMock).toHaveBeenCalledWith(['b', 'a']);
  });

  it('他人の ID が混ざってもサーバーへは自分のものだけ送る', async () => {
    await loadThree();
    reorderMock.mockResolvedValueOnce(undefined);

    await reorderDashboards(['z', 'b', 'a']);

    expect(getDashboardsSnapshot()?.map((d) => d.id)).toEqual(['b', 'a', 'z']);
    expect(reorderMock).toHaveBeenCalledWith(['b', 'a']);
  });

  it('sortOrder も新しい並びに合わせる（サーバーの採番と一致させる）', async () => {
    await loadThree();
    reorderMock.mockResolvedValueOnce(undefined);

    await reorderDashboards(['b', 'a']);

    expect(getDashboardsSnapshot()?.map((d) => [d.id, d.sortOrder])).toEqual([
      ['b', 0],
      ['a', 1],
      ['z', others.sortOrder]
    ]);
  });

  it('PUT の完了を待たずに並びを入れ替える', async () => {
    await loadThree();
    let resolveReorder: () => void = () => {};
    reorderMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveReorder = () => resolve();
      })
    );

    const saving = reorderDashboards(['b', 'a']);
    expect(getDashboardsSnapshot()?.map((d) => d.id)).toEqual(['b', 'a', 'z']);

    resolveReorder();
    await saving;
  });

  it('失敗したら元の並びへ戻す（1件も消えない）', async () => {
    await loadThree();
    reorderMock.mockRejectedValueOnce(new Error('network'));

    await reorderDashboards(['b', 'a']);

    expect(getDashboardsSnapshot()).toEqual([mine1, others, mine2]);
  });

  it('未取得なら通信しない', async () => {
    await reorderDashboards(['b', 'a']);

    expect(reorderMock).not.toHaveBeenCalled();
  });
});

describe('applySummary', () => {
  it('PUT 後の最新メタで該当行を差し替える（位置は維持する）', async () => {
    getMock.mockResolvedValue([mine1, mine2, others]);
    await ensureDashboardsLoaded();

    applySummary({ ...mine2, name: '改名した' });

    expect(getDashboardsSnapshot()?.map((d) => d.name)).toEqual([
      '自分A',
      '改名した',
      '他人の公開'
    ]);
  });

  it('一覧に無い ID は末尾へ足す', async () => {
    getMock.mockResolvedValue([mine1]);
    await ensureDashboardsLoaded();

    applySummary(mine2);

    expect(getDashboardsSnapshot()?.map((d) => d.id)).toEqual(['a', 'b']);
  });

  it('未取得なら何もしない（通信もしない）', () => {
    applySummary(mine1);

    expect(getDashboardsSnapshot()).toBeNull();
    expect(getMock).not.toHaveBeenCalled();
  });
});

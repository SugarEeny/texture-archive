import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  subscribeCustomViews,
  getCustomViews,
  ensureCustomViewsLoaded,
  saveCustomViews,
  resetCustomViewsForTest
} from './customViewsStore';
import { createMockCustomView } from '../test-utils/mockCustomView';

vi.mock('../services/api', () => ({
  api: {
    getCustomViews: vi.fn(),
    updateCustomViews: vi.fn()
  }
}));

const { api } = await import('../services/api');
const getMock = vi.mocked(api.getCustomViews);
const putMock = vi.mocked(api.updateCustomViews);

const viewA = createMockCustomView();
const viewB = createMockCustomView({ id: 'view-2', name: '今月買ったもの' });

beforeEach(() => {
  vi.clearAllMocks();
  resetCustomViewsForTest();
});

describe('customViewsStore', () => {
  it('取得前は null（「空のビュー一覧」と区別する）', () => {
    expect(getCustomViews()).toBeNull();
  });

  it('同時に呼んでも取得は1回だけ', async () => {
    getMock.mockResolvedValue([viewA]);

    await Promise.all([ensureCustomViewsLoaded(), ensureCustomViewsLoaded()]);

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getCustomViews()).toEqual([viewA]);
  });

  it('取得すると購読者へ通知する', async () => {
    getMock.mockResolvedValue([viewA]);
    const listener = vi.fn();
    subscribeCustomViews(listener);

    await ensureCustomViewsLoaded();

    expect(listener).toHaveBeenCalled();
  });

  it('取得に失敗したら次の呼び出しで再試行する', async () => {
    getMock.mockRejectedValueOnce(new Error('network'));
    await ensureCustomViewsLoaded();
    expect(getCustomViews()).toBeNull();

    getMock.mockResolvedValueOnce([viewA]);
    await ensureCustomViewsLoaded();

    expect(getMock).toHaveBeenCalledTimes(2);
    expect(getCustomViews()).toEqual([viewA]);
  });

  it('保存は PUT の完了を待たずに反映する（サイドバーが即座に更新される）', async () => {
    getMock.mockResolvedValue([viewA]);
    await ensureCustomViewsLoaded();
    let resolvePut: (v: (typeof viewA)[]) => void = () => {};
    putMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePut = resolve;
      })
    );

    const saving = saveCustomViews([viewA, viewB]);
    expect(getCustomViews()).toEqual([viewA, viewB]);

    resolvePut([viewA, viewB]);
    await expect(saving).resolves.toBe(true);
  });

  it('保存に失敗したら元の配列へ戻す', async () => {
    getMock.mockResolvedValue([viewA]);
    await ensureCustomViewsLoaded();
    putMock.mockRejectedValueOnce(new Error('network'));

    await expect(saveCustomViews([viewA, viewB])).resolves.toBe(false);
    expect(getCustomViews()).toEqual([viewA]);
  });

  it('保存後に再取得しても PUT した値のまま（キャッシュが巻き戻らない）', async () => {
    getMock.mockResolvedValue([viewA]);
    await ensureCustomViewsLoaded();
    putMock.mockResolvedValueOnce([viewA, viewB]);

    await saveCustomViews([viewA, viewB]);
    await ensureCustomViewsLoaded();

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getCustomViews()).toEqual([viewA, viewB]);
  });
});

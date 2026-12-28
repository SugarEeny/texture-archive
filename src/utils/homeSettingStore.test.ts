import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  subscribeHomeSetting,
  getHomeSettingSnapshot,
  ensureHomeSettingLoaded,
  getHomeSettingLoadFailed,
  saveHomeSetting,
  useHomeSetting,
  invalidateHomeSetting,
  resetHomeSettingForTest
} from './homeSettingStore';

vi.mock('../services/api', () => ({
  api: { getHomeSetting: vi.fn(), putHomeSetting: vi.fn() }
}));

const { api } = await import('../services/api');
const getMock = vi.mocked(api.getHomeSetting);
const putMock = vi.mocked(api.putHomeSetting);

beforeEach(() => {
  resetHomeSettingForTest();
  vi.clearAllMocks();
  getMock.mockResolvedValue({ kind: 'first-dashboard' });
  putMock.mockImplementation(async (s) => s);
});

describe('ensureHomeSettingLoaded', () => {
  it('未取得なら取得して購読者へ通知する', async () => {
    const listener = vi.fn();
    subscribeHomeSetting(listener);
    expect(getHomeSettingSnapshot()).toBeNull();

    await ensureHomeSettingLoaded();
    expect(getHomeSettingSnapshot()).toEqual({ kind: 'first-dashboard' });
    expect(listener).toHaveBeenCalled();
  });

  it('取得済みなら通信しない', async () => {
    await ensureHomeSettingLoaded();
    await ensureHomeSettingLoaded();
    expect(getMock).toHaveBeenCalledTimes(1);
  });

  // 設定画面と `/` の解決が同時にマウントされ得るので dedup する
  it('同時に呼ばれても通信は1回', async () => {
    await Promise.all([ensureHomeSettingLoaded(), ensureHomeSettingLoaded()]);
    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('失敗しても例外を投げず、次回に取り直す', async () => {
    getMock.mockRejectedValueOnce(new Error('boom'));
    await ensureHomeSettingLoaded();
    expect(getHomeSettingSnapshot()).toBeNull();

    await ensureHomeSettingLoaded();
    expect(getMock).toHaveBeenCalledTimes(2);
    expect(getHomeSettingSnapshot()).toEqual({ kind: 'first-dashboard' });
  });

  // 値は null のままなので、これが無いと待っている側は「未取得」と区別できない
  it('失敗を記録して購読者へ通知する（待っている側を待ち続けさせない）', async () => {
    const listener = vi.fn();
    subscribeHomeSetting(listener);
    getMock.mockRejectedValueOnce(new Error('boom'));

    await ensureHomeSettingLoaded();
    expect(getHomeSettingLoadFailed()).toBe(true);
    expect(listener).toHaveBeenCalled();
  });

  it('取り直しの開始時に失敗の記録を降ろす', async () => {
    getMock.mockRejectedValueOnce(new Error('boom'));
    await ensureHomeSettingLoaded();
    expect(getHomeSettingLoadFailed()).toBe(true);

    await ensureHomeSettingLoaded();
    expect(getHomeSettingLoadFailed()).toBe(false);
  });

  it('成功しているうちは失敗の記録が立たない', async () => {
    await ensureHomeSettingLoaded();
    expect(getHomeSettingLoadFailed()).toBe(false);
  });
});

describe('saveHomeSetting', () => {
  it('先に画面へ反映してから PUT する', async () => {
    await ensureHomeSettingLoaded();
    const next = { kind: 'dashboard', dashboardId: 'a' } as const;

    const promise = saveHomeSetting(next);
    // await より前にスナップショットが変わっている（楽観更新）
    expect(getHomeSettingSnapshot()).toEqual(next);
    expect(await promise).toBe(true);
    expect(putMock).toHaveBeenCalledWith(next);
  });

  it('失敗したら元の値へ戻す', async () => {
    await ensureHomeSettingLoaded();
    putMock.mockRejectedValueOnce(new Error('boom'));

    expect(await saveHomeSetting({ kind: 'contents' })).toBe(false);
    expect(getHomeSettingSnapshot()).toEqual({ kind: 'first-dashboard' });
  });
});

describe('invalidateHomeSetting', () => {
  // ログアウト → 別ユーザーでログインしたときに前のユーザーのホームを引き継がせない
  it('値を捨てて購読者へ通知し、次回参照で取り直す', async () => {
    await ensureHomeSettingLoaded();
    const listener = vi.fn();
    subscribeHomeSetting(listener);

    invalidateHomeSetting();
    expect(getHomeSettingSnapshot()).toBeNull();
    expect(listener).toHaveBeenCalled();

    await ensureHomeSettingLoaded();
    expect(getMock).toHaveBeenCalledTimes(2);
  });
});

describe('useHomeSetting', () => {
  it('未取得なら自分で取得を促す', async () => {
    const { result } = renderHook(() => useHomeSetting());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toEqual({ kind: 'first-dashboard' }));
  });
});

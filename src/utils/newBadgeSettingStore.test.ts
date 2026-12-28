import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  useNewBadgeSetting,
  useNewBadgeSettingReadOnly,
  saveNewBadgeSetting,
  invalidateNewBadgeSetting,
  resetNewBadgeSettingForTest
} from './newBadgeSettingStore';
import type { NewBadgeSetting } from '../types/newBadgeSetting';

vi.mock('../services/api', () => ({
  api: { getNewBadgeSetting: vi.fn(), putNewBadgeSetting: vi.fn() }
}));

const { api } = await import('../services/api');
const getMock = vi.mocked(api.getNewBadgeSetting);
const putMock = vi.mocked(api.putNewBadgeSetting);

const DEFAULT: NewBadgeSetting = { enabled: true, days: 7, basis: 'created', hideOpened: true };

beforeEach(() => {
  resetNewBadgeSettingForTest();
  vi.clearAllMocks();
  getMock.mockResolvedValue(DEFAULT);
  putMock.mockImplementation(async (s) => s);
});

describe('newBadgeSettingStore', () => {
  it('useNewBadgeSetting は取得を始めて値を返す', async () => {
    const { result } = renderHook(() => useNewBadgeSetting());
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
  });

  it('読み取り専用フックは取得を始めず、未取得なら null', async () => {
    const { result } = renderHook(() => useNewBadgeSettingReadOnly());
    await Promise.resolve();
    expect(getMock).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });

  it('保存は 4 キー全部を送り、読み取り専用フックにも反映される', async () => {
    const { result } = renderHook(() => useNewBadgeSettingReadOnly());
    const next: NewBadgeSetting = { enabled: false, days: 30, basis: 'release', hideOpened: false };
    await expect(saveNewBadgeSetting(next)).resolves.toBe(true);
    expect(putMock).toHaveBeenCalledWith(next);
    expect(Object.keys(putMock.mock.calls[0][0]).sort()).toEqual([
      'basis',
      'days',
      'enabled',
      'hideOpened'
    ]);
    await waitFor(() => expect(result.current).toEqual(next));
  });

  it('保存に失敗したら元の値へ戻す', async () => {
    const { result } = renderHook(() => useNewBadgeSetting());
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
    putMock.mockRejectedValueOnce(new Error('boom'));
    await expect(saveNewBadgeSetting({ ...DEFAULT, days: 30 })).resolves.toBe(false);
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
  });

  it('invalidate で捨てて取り直す', async () => {
    const { result } = renderHook(() => useNewBadgeSetting());
    await waitFor(() => expect(result.current).toEqual(DEFAULT));
    getMock.mockResolvedValue({ ...DEFAULT, days: 14 });
    invalidateNewBadgeSetting();
    await waitFor(() => expect(result.current?.days).toBe(14));
  });
});

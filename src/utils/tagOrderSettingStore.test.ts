import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  invalidateTagOrderSetting,
  resetTagOrderSettingForTest,
  saveTagOrderSetting,
  useTagOrder,
  useTagOrderSetting
} from './tagOrderSettingStore';

vi.mock('../services/api', () => ({
  api: { getTagOrderSetting: vi.fn(), putTagOrderSetting: vi.fn() }
}));

const { api } = await import('../services/api');
const getMock = vi.mocked(api.getTagOrderSetting);
const putMock = vi.mocked(api.putTagOrderSetting);

beforeEach(() => {
  resetTagOrderSettingForTest();
  vi.clearAllMocks();
  getMock.mockResolvedValue({ order: 'name' });
  putMock.mockImplementation(async (s) => s);
});

describe('tagOrderSettingStore', () => {
  it('useTagOrder は取得を始めず、未取得の間は使用件数の多い順として扱う', async () => {
    const { result } = renderHook(() => useTagOrder());
    await Promise.resolve();
    expect(getMock).not.toHaveBeenCalled();
    expect(result.current).toBe('usage');
  });

  it('useTagOrderSetting が取得を始め、useTagOrder にも届く', async () => {
    const { result } = renderHook(() => ({ setting: useTagOrderSetting(), order: useTagOrder() }));
    await waitFor(() =>
      expect(result.current).toEqual({ setting: { order: 'name' }, order: 'name' })
    );
  });

  it('保存は先に反映し、失敗したら元へ戻す', async () => {
    const { result } = renderHook(() => useTagOrder());
    await expect(saveTagOrderSetting({ order: 'newest' })).resolves.toBe(true);
    await waitFor(() => expect(result.current).toBe('newest'));
    putMock.mockRejectedValueOnce(new Error('boom'));
    await expect(saveTagOrderSetting({ order: 'name' })).resolves.toBe(false);
    await waitFor(() => expect(result.current).toBe('newest'));
  });

  it('invalidate で前の人の設定を捨てる', async () => {
    await saveTagOrderSetting({ order: 'newest' });
    invalidateTagOrderSetting();
    const { result } = renderHook(() => useTagOrder());
    expect(result.current).toBe('usage');
  });
});

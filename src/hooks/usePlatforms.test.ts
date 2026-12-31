import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePlatforms } from './usePlatforms';
import { api } from '../services/api';
import type { PlatformWithUsage } from '../services/api';

vi.mock('../services/api');

// 作品フォームのプラットフォームの選択肢は master-data から引くので、変更後にそちらも読み直す
const mockRefresh = vi.fn(async () => {});
vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({ refresh: mockRefresh })
}));

const mockPlatforms: PlatformWithUsage[] = [
  {
    id: 1,
    name: 'サンプルストアA',
    type: 'purchase',
    iconPath: null,
    domains: ['example.com'],
    aliases: [],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 3
  },
  {
    id: 2,
    name: 'サンプルサブスクB',
    type: 'subscription',
    iconPath: null,
    domains: [],
    aliases: [],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 0
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getPlatforms).mockResolvedValue(mockPlatforms);
  vi.mocked(api.createPlatform).mockResolvedValue({
    id: 3,
    name: 'new',
    type: 'purchase',
    iconPath: null,
    domains: [],
    aliases: [],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 0
  });
  vi.mocked(api.updatePlatform).mockResolvedValue({ ...mockPlatforms[0], name: '更新済み' });
  vi.mocked(api.deletePlatform).mockResolvedValue(undefined);
});

describe('usePlatforms', () => {
  it('初期状態は platforms=[] でフェッチ中は isLoading=true', async () => {
    const { result } = renderHook(() => usePlatforms());
    expect(result.current.platforms).toEqual([]);
    expect(result.current.isLoading).toBe(true);
    await act(async () => {}); // 非同期 state 更新を flush
  });

  it('マウント後に getPlatforms が呼ばれて platforms が更新される', async () => {
    const { result } = renderHook(() => usePlatforms());
    await act(async () => {});
    expect(api.getPlatforms).toHaveBeenCalled();
    expect(result.current.platforms).toEqual(mockPlatforms);
  });

  it('createPlatform を呼ぶと API が呼ばれ一覧が再取得される', async () => {
    const { result } = renderHook(() => usePlatforms());
    await act(async () => {
      await result.current.createPlatform({ name: 'new', type: 'purchase' });
    });
    expect(api.createPlatform).toHaveBeenCalledWith({ name: 'new', type: 'purchase' });
    expect(api.getPlatforms).toHaveBeenCalledTimes(2);
  });

  it('updatePlatform を呼ぶと API が呼ばれ一覧が再取得される', async () => {
    const { result } = renderHook(() => usePlatforms());
    await act(async () => {
      await result.current.updatePlatform(1, { name: '更新済み' });
    });
    expect(api.updatePlatform).toHaveBeenCalledWith(1, { name: '更新済み' });
    expect(api.getPlatforms).toHaveBeenCalledTimes(2);
  });

  it('billingPeriod は create / update でそのまま API へ渡る', async () => {
    const { result } = renderHook(() => usePlatforms());
    await act(async () => {
      await result.current.createPlatform({
        name: 'new',
        type: 'subscription',
        billingPeriod: 'monthEnd'
      });
      await result.current.updatePlatform(1, { billingPeriod: 'monthEnd' });
    });
    expect(api.createPlatform).toHaveBeenCalledWith({
      name: 'new',
      type: 'subscription',
      billingPeriod: 'monthEnd'
    });
    expect(api.updatePlatform).toHaveBeenCalledWith(1, { billingPeriod: 'monthEnd' });
  });

  it('deletePlatform を呼ぶと API が呼ばれ一覧が再取得される', async () => {
    const { result } = renderHook(() => usePlatforms());
    await act(async () => {
      await result.current.deletePlatform(2);
    });
    expect(api.deletePlatform).toHaveBeenCalledWith(2);
    expect(api.getPlatforms).toHaveBeenCalledTimes(2);
  });

  it('作成・更新・削除のたびに master-data も読み直す（初回の読み込みでは読まない）', async () => {
    const { result } = renderHook(() => usePlatforms());
    await act(async () => {});
    expect(mockRefresh).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.createPlatform({ name: 'new', type: 'purchase' });
    });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.updatePlatform(1, { name: '更新済み' });
    });
    expect(mockRefresh).toHaveBeenCalledTimes(2);
    await act(async () => {
      await result.current.deletePlatform(2);
    });
    expect(mockRefresh).toHaveBeenCalledTimes(3);
  });

  it('refresh（アイコンの差し替え・統合の後）でも master-data を取り直す', async () => {
    const { result } = renderHook(() => usePlatforms());
    await act(async () => {});
    await act(async () => {
      await result.current.refresh();
    });
    expect(api.getPlatforms).toHaveBeenCalledTimes(2);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });
});

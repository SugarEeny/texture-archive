import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSubscriptionPlans } from './useSubscriptionPlans';
import { api } from '../services/api';
import type { SubscriptionPlanWithUsage } from '../services/api';
import type { BannerChange } from '../utils/bannerImage';

vi.mock('../services/api');

const mockPlans: SubscriptionPlanWithUsage[] = [
  {
    id: 1,
    name: 'プレミアム',
    tier: 1,
    authorId: 10,
    archivedAt: null,
    usageCount: 5,
    platformIds: [],
    bannerPath: null,
    description: null
  },
  {
    id: 2,
    name: 'スタンダード',
    tier: 2,
    authorId: 10,
    archivedAt: null,
    usageCount: 0,
    platformIds: [],
    bannerPath: null,
    description: null
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getSubscriptionPlansWithUsage).mockResolvedValue(mockPlans);
  vi.mocked(api.createSubscriptionPlan).mockResolvedValue({
    id: 3,
    name: '新プラン',
    tier: 3,
    authorId: 10,
    archivedAt: null
  });
  vi.mocked(api.updateSubscriptionPlan).mockResolvedValue({ ...mockPlans[0], name: '更新済み' });
  vi.mocked(api.deleteSubscriptionPlan).mockResolvedValue(undefined);
  vi.mocked(api.archiveSubscriptionPlan).mockResolvedValue(undefined);
  vi.mocked(api.uploadSubscriptionPlanBanner).mockResolvedValue(undefined);
  vi.mocked(api.deleteSubscriptionPlanBanner).mockResolvedValue(undefined);
});

describe('useSubscriptionPlans', () => {
  it('初期状態は plans=[] isLoading=true', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    expect(result.current.plans).toEqual([]);
    expect(result.current.isLoading).toBe(true);
    await act(async () => {}); // 非同期 state 更新を flush
  });

  it('マウント後に getSubscriptionPlansWithUsage(true) が呼ばれる', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {});
    expect(api.getSubscriptionPlansWithUsage).toHaveBeenCalledWith(true);
    expect(result.current.plans).toEqual(mockPlans);
  });

  it('createPlan を呼ぶと API が呼ばれ再取得される', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {
      await result.current.createPlan({ name: '新プラン', tier: 3, authorId: 10 });
    });
    expect(api.createSubscriptionPlan).toHaveBeenCalledWith({
      name: '新プラン',
      tier: 3,
      authorId: 10
    });
    expect(api.getSubscriptionPlansWithUsage).toHaveBeenCalledTimes(2);
  });

  it('updatePlan を呼ぶと API が呼ばれ再取得される', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {
      await result.current.updatePlan(1, { name: '更新済み', authorId: 10 });
    });
    expect(api.updateSubscriptionPlan).toHaveBeenCalledWith(1, { name: '更新済み', authorId: 10 });
    expect(api.getSubscriptionPlansWithUsage).toHaveBeenCalledTimes(2);
  });

  it('deletePlan を呼ぶと API が呼ばれ再取得される', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {
      await result.current.deletePlan(2);
    });
    expect(api.deleteSubscriptionPlan).toHaveBeenCalledWith(2);
    expect(api.getSubscriptionPlansWithUsage).toHaveBeenCalledTimes(2);
  });

  it('archivePlan を呼ぶと archiveSubscriptionPlan が呼ばれ再取得される', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {
      await result.current.archivePlan(1);
    });
    expect(api.archiveSubscriptionPlan).toHaveBeenCalledWith(1);
    expect(api.getSubscriptionPlansWithUsage).toHaveBeenCalledTimes(2);
  });
});

describe('useSubscriptionPlans のバナー画像', () => {
  const file = new File([new Uint8Array([1])], 'banner.png', { type: 'image/png' });
  const setBanner: BannerChange = { kind: 'set', file };
  const clearBanner: BannerChange = { kind: 'clear' };
  const createData = { name: '新プラン', tier: 3, authorId: 10 };

  it('createPlan の banner 未指定では画像 API を呼ばない', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {
      await result.current.createPlan(createData);
    });
    expect(api.uploadSubscriptionPlanBanner).not.toHaveBeenCalled();
    expect(api.deleteSubscriptionPlanBanner).not.toHaveBeenCalled();
  });

  it('createPlan の banner=set は作成された id でアップロードし、その後で再取得する', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {});
    vi.mocked(api.getSubscriptionPlansWithUsage).mockClear();

    await act(async () => {
      await result.current.createPlan(createData, setBanner);
    });

    expect(api.createSubscriptionPlan).toHaveBeenCalledWith(createData);
    expect(api.uploadSubscriptionPlanBanner).toHaveBeenCalledWith(3, file);
    expect(api.getSubscriptionPlansWithUsage).toHaveBeenCalledTimes(1);
    const upload = vi.mocked(api.uploadSubscriptionPlanBanner).mock.invocationCallOrder[0];
    const refetch = vi.mocked(api.getSubscriptionPlansWithUsage).mock.invocationCallOrder[0];
    expect(upload).toBeLessThan(refetch);
  });

  it('createPlan の banner=clear は作成時には意味が無いので無視する（DELETE も呼ばない）', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {
      await result.current.createPlan(createData, clearBanner);
    });
    expect(api.uploadSubscriptionPlanBanner).not.toHaveBeenCalled();
    expect(api.deleteSubscriptionPlanBanner).not.toHaveBeenCalled();
  });

  it('updatePlan の banner 未指定では画像 API を呼ばない', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {
      await result.current.updatePlan(1, { name: '更新済み' });
    });
    expect(api.uploadSubscriptionPlanBanner).not.toHaveBeenCalled();
    expect(api.deleteSubscriptionPlanBanner).not.toHaveBeenCalled();
  });

  it('updatePlan の banner=set は更新の後に同じ id でアップロードする', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {
      await result.current.updatePlan(1, { name: '更新済み' }, setBanner);
    });
    expect(api.updateSubscriptionPlan).toHaveBeenCalledWith(1, { name: '更新済み' });
    expect(api.uploadSubscriptionPlanBanner).toHaveBeenCalledWith(1, file);
    expect(api.deleteSubscriptionPlanBanner).not.toHaveBeenCalled();
    const put = vi.mocked(api.updateSubscriptionPlan).mock.invocationCallOrder[0];
    const upload = vi.mocked(api.uploadSubscriptionPlanBanner).mock.invocationCallOrder[0];
    expect(put).toBeLessThan(upload);
  });

  it('updatePlan の banner=clear は DELETE を呼ぶ', async () => {
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {
      await result.current.updatePlan(1, { name: '更新済み' }, clearBanner);
    });
    expect(api.deleteSubscriptionPlanBanner).toHaveBeenCalledWith(1);
    expect(api.uploadSubscriptionPlanBanner).not.toHaveBeenCalled();
  });

  it('作成後のアップロードに失敗しても一覧を取り直し、例外は投げ直す（ダイアログを開いたままにするため）', async () => {
    const failure = new Error('SVG は使えません');
    vi.mocked(api.uploadSubscriptionPlanBanner).mockRejectedValue(failure);
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {});
    vi.mocked(api.getSubscriptionPlansWithUsage).mockClear();

    let caught: unknown;
    await act(async () => {
      caught = await result.current.createPlan(createData, setBanner).catch((e: unknown) => e);
    });

    expect(caught).toBe(failure);
    // 本体（プランの作成）はもう反映済みなので、画面には出す
    expect(api.getSubscriptionPlansWithUsage).toHaveBeenCalledTimes(1);
  });

  it('更新後のアップロード / 削除に失敗しても一覧を取り直し、例外は投げ直す', async () => {
    const failure = new Error('失敗');
    vi.mocked(api.uploadSubscriptionPlanBanner).mockRejectedValue(failure);
    vi.mocked(api.deleteSubscriptionPlanBanner).mockRejectedValue(failure);
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {});

    for (const banner of [setBanner, clearBanner]) {
      vi.mocked(api.getSubscriptionPlansWithUsage).mockClear();
      let caught: unknown;
      await act(async () => {
        caught = await result.current.updatePlan(1, { name: 'x' }, banner).catch((e: unknown) => e);
      });
      expect(caught).toBe(failure);
      expect(api.getSubscriptionPlansWithUsage).toHaveBeenCalledTimes(1);
    }
  });

  it('本体の保存に失敗したら画像 API は呼ばず、一覧も取り直さない（何も変わっていない）', async () => {
    const failure = new Error('同名のプランがあります');
    vi.mocked(api.createSubscriptionPlan).mockRejectedValue(failure);
    vi.mocked(api.updateSubscriptionPlan).mockRejectedValue(failure);
    const { result } = renderHook(() => useSubscriptionPlans());
    await act(async () => {});
    vi.mocked(api.getSubscriptionPlansWithUsage).mockClear();

    let created: unknown;
    let updated: unknown;
    await act(async () => {
      created = await result.current.createPlan(createData, setBanner).catch((e: unknown) => e);
      updated = await result.current
        .updatePlan(1, { name: 'x' }, setBanner)
        .catch((e: unknown) => e);
    });

    expect(created).toBe(failure);
    expect(updated).toBe(failure);
    expect(api.uploadSubscriptionPlanBanner).not.toHaveBeenCalled();
    expect(api.getSubscriptionPlansWithUsage).not.toHaveBeenCalled();
  });
});

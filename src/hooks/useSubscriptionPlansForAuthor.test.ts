import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSubscriptionPlansForAuthor } from './useSubscriptionPlansForAuthor';
import { api } from '../services/api';
import type { SubscriptionPlan } from '../services/api';

vi.mock('../services/api');

const PLANS_OF_1: SubscriptionPlan[] = [
  { id: 10, name: '作者1のプラン', tier: 1, authorId: 1, archivedAt: null }
];
const PLANS_OF_2: SubscriptionPlan[] = [
  { id: 20, name: '作者2のプラン', tier: 1, authorId: 2, archivedAt: null }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getSubscriptionPlans).mockResolvedValue([]);
});

describe('useSubscriptionPlansForAuthor', () => {
  it('authorId があるときは id で引く（同名別人を取り違えないため名前では引かない）', async () => {
    renderHook(() => useSubscriptionPlansForAuthor(42, '作者A'));
    await act(async () => {});

    expect(api.getSubscriptionPlans).toHaveBeenCalledWith({
      authorId: 42,
      includeArchived: true
    });
  });

  it('authorId が null なら従来どおり名前で引く（後方互換）', async () => {
    renderHook(() => useSubscriptionPlansForAuthor(null, '作者A'));
    await act(async () => {});

    expect(api.getSubscriptionPlans).toHaveBeenCalledWith({
      authorName: '作者A',
      includeArchived: true
    });
  });

  it('authorId も名前も無ければ絞り込まず全件を引く', async () => {
    renderHook(() => useSubscriptionPlansForAuthor(null, ''));
    await act(async () => {});

    expect(api.getSubscriptionPlans).toHaveBeenCalledWith({ includeArchived: true });
  });

  it('取得結果を返す', async () => {
    vi.mocked(api.getSubscriptionPlans).mockResolvedValue(PLANS_OF_1);
    const { result } = renderHook(() => useSubscriptionPlansForAuthor(1, '同名'));
    await act(async () => {});

    expect(result.current.plans).toEqual(PLANS_OF_1);
  });

  // 依存配列から authorId が抜けると「作者を選び直してもプランが古いまま」になる
  it('名前が同じでも authorId が変わればプランを取り直す（同名別人の選び分け）', async () => {
    vi.mocked(api.getSubscriptionPlans).mockResolvedValue(PLANS_OF_1);
    const { result, rerender } = renderHook(
      ({ id }: { id: number }) => useSubscriptionPlansForAuthor(id, '同名'),
      { initialProps: { id: 1 } }
    );
    await act(async () => {});
    expect(result.current.plans).toEqual(PLANS_OF_1);

    vi.mocked(api.getSubscriptionPlans).mockResolvedValue(PLANS_OF_2);
    rerender({ id: 2 });
    await act(async () => {});

    expect(api.getSubscriptionPlans).toHaveBeenLastCalledWith({
      authorId: 2,
      includeArchived: true
    });
    expect(result.current.plans).toEqual(PLANS_OF_2);
  });

  it('authorId も名前も変わらなければ取り直さない', async () => {
    const { rerender } = renderHook(() => useSubscriptionPlansForAuthor(1, '作者A'));
    await act(async () => {});
    rerender();
    await act(async () => {});

    expect(api.getSubscriptionPlans).toHaveBeenCalledTimes(1);
  });

  it('取得に成功したときだけ loaded が立つ', async () => {
    vi.mocked(api.getSubscriptionPlans).mockResolvedValue(PLANS_OF_1);
    const { result } = renderHook(() => useSubscriptionPlansForAuthor(1, '作者A'));

    expect(result.current.loaded).toBe(false);
    await act(async () => {});
    expect(result.current.loaded).toBe(true);
    expect(result.current.plans).toEqual(PLANS_OF_1);
  });

  it('取得に失敗したら loaded は false のまま（空配列を「プランが無い」と誤認させない）', async () => {
    vi.mocked(api.getSubscriptionPlans).mockRejectedValue(new Error('失敗'));
    const { result } = renderHook(() => useSubscriptionPlansForAuthor(1, '作者A'));
    await act(async () => {});

    expect(result.current.loaded).toBe(false);
    expect(result.current.plans).toEqual([]);
  });

  it('作者を切り替えたら loaded がいったん下がる（前の作者の一覧で判定させない）', async () => {
    vi.mocked(api.getSubscriptionPlans).mockResolvedValue(PLANS_OF_1);
    const { result, rerender } = renderHook(
      ({ id }: { id: number }) => useSubscriptionPlansForAuthor(id, '作者A'),
      { initialProps: { id: 1 } }
    );
    await act(async () => {});
    expect(result.current.loaded).toBe(true);

    vi.mocked(api.getSubscriptionPlans).mockResolvedValue(PLANS_OF_2);
    rerender({ id: 2 });
    expect(result.current.loaded).toBe(false);
    await act(async () => {});
    expect(result.current.plans).toEqual(PLANS_OF_2);
  });
});

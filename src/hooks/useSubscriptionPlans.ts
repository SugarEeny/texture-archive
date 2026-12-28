import { useState, useEffect, useCallback } from 'react';
import { api, SubscriptionPlanWithUsage } from '../services/api';
import type { BannerChange } from '../utils/bannerImage';

interface PlanFee {
  fee?: number | null;
  currency?: string | null;
  /** 省略は変更しない（更新）、null で消える */
  description?: string | null;
}

interface UseSubscriptionPlansReturn {
  plans: SubscriptionPlanWithUsage[];
  isLoading: boolean;
  /**
   * `banner` が `set` ならプラン作成後に、作成された id で画像を登録する（`clear` は作成時は無視）。
   * 画像の登録に失敗しても作成済みのプランは一覧に出し、例外は投げ直す（ダイアログを開いたままにするため）。
   */
  createPlan: (
    data: { name: string; tier: number; authorId: number } & PlanFee,
    banner?: BannerChange
  ) => Promise<void>;
  /** `banner` が `set` なら登録 / 差し替え、`clear` なら外す。未指定なら画像 API は呼ばない。失敗時の扱いは createPlan と同じ */
  updatePlan: (
    id: number,
    data: { name?: string; tier?: number; authorId?: number } & PlanFee,
    banner?: BannerChange
  ) => Promise<void>;
  deletePlan: (id: number) => Promise<void>;
  archivePlan: (id: number) => Promise<void>;
}

export function useSubscriptionPlans(): UseSubscriptionPlansReturn {
  const [plans, setPlans] = useState<SubscriptionPlanWithUsage[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchPlans = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.getSubscriptionPlansWithUsage(true);
      setPlans(data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const createPlan = useCallback(
    async (
      data: { name: string; tier: number; authorId: number } & PlanFee,
      banner?: BannerChange
    ) => {
      // 本体の保存に失敗したら何も変わっていないので、取り直さずそのまま投げる
      const created = await api.createSubscriptionPlan(data);
      try {
        if (banner?.kind === 'set') await api.uploadSubscriptionPlanBanner(created.id, banner.file);
      } finally {
        // 画像が失敗しても、作成済みのプランは画面に出す
        await fetchPlans();
      }
    },
    [fetchPlans]
  );

  const updatePlan = useCallback(
    async (
      id: number,
      data: { name?: string; tier?: number; authorId?: number } & PlanFee,
      banner?: BannerChange
    ) => {
      await api.updateSubscriptionPlan(id, data);
      try {
        if (banner?.kind === 'set') await api.uploadSubscriptionPlanBanner(id, banner.file);
        else if (banner?.kind === 'clear') await api.deleteSubscriptionPlanBanner(id);
      } finally {
        await fetchPlans();
      }
    },
    [fetchPlans]
  );

  const deletePlan = useCallback(
    async (id: number) => {
      await api.deleteSubscriptionPlan(id);
      await fetchPlans();
    },
    [fetchPlans]
  );

  const archivePlan = useCallback(
    async (id: number) => {
      await api.archiveSubscriptionPlan(id);
      await fetchPlans();
    },
    [fetchPlans]
  );

  return { plans, isLoading, createPlan, updatePlan, deletePlan, archivePlan };
}

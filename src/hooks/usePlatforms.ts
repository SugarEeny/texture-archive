import { useState, useEffect, useCallback } from 'react';
import { api, PlatformWithUsage, PlatformType } from '../services/api';
import type { BillingPeriod } from '../../server/helpers/subscriptionContracts/billingPeriod';
import { useMasterData } from '../contexts/useMasterData';

interface CreatePlatformInput {
  name: string;
  type: PlatformType;
  domains?: string[];
  aliases?: string[];
  billingPeriod?: BillingPeriod;
  iconPath?: string | null;
}

interface UpdatePlatformInput {
  name?: string;
  type?: PlatformType;
  domains?: string[];
  aliases?: string[];
  billingPeriod?: BillingPeriod;
  iconPath?: string | null;
  /** 仮登録を確認済みにする（false だけ） */
  provisional?: false;
}

interface UsePlatformsReturn {
  platforms: PlatformWithUsage[];
  isLoading: boolean;
  /** アイコンは別エンドポイントへ送るので、作成後の id を返す */
  createPlatform: (data: CreatePlatformInput) => Promise<PlatformWithUsage>;
  updatePlatform: (id: number, data: UpdatePlatformInput) => Promise<void>;
  deletePlatform: (id: number) => Promise<void>;
  refresh: () => Promise<void>;
}

/**
 * プラットフォームマスタ（/master/platforms）。
 *
 * 変更後は一覧だけでなく master-data も取り直す — 作品フォームのプラットフォームの選択肢は
 * `useMasterData().platforms` から引くので、作成・改名・削除が同じタブで反映されるように
 * （useCreatorTypes と同じ。統合は PlatformMergeDialog が自分で両方を読み直す）
 */
export function usePlatforms(): UsePlatformsReturn {
  const { refresh: refreshMasterData } = useMasterData();
  const [platforms, setPlatforms] = useState<PlatformWithUsage[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchPlatforms = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.getPlatforms();
      setPlatforms(data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlatforms();
  }, [fetchPlatforms]);

  const afterChange = useCallback(async () => {
    await Promise.all([fetchPlatforms(), refreshMasterData()]);
  }, [fetchPlatforms, refreshMasterData]);

  const createPlatform = useCallback(
    async (data: CreatePlatformInput): Promise<PlatformWithUsage> => {
      const platform = await api.createPlatform(data);
      await afterChange();
      return platform;
    },
    [afterChange]
  );

  const updatePlatform = useCallback(
    async (id: number, data: UpdatePlatformInput) => {
      await api.updatePlatform(id, data);
      await afterChange();
    },
    [afterChange]
  );

  const deletePlatform = useCallback(
    async (id: number) => {
      await api.deletePlatform(id);
      await afterChange();
    },
    [afterChange]
  );

  return {
    platforms,
    isLoading,
    createPlatform,
    updatePlatform,
    deletePlatform,
    refresh: fetchPlatforms
  };
}

import { useState, useEffect, useCallback } from 'react';
import { api, CreatorWithUsage } from '../services/api';
import type { EntityLinkInput } from '../services/api';
import type { BannerChange } from '../utils/bannerImage';
import { useMasterData } from '../contexts/useMasterData';

interface UseCreatorsReturn {
  creators: CreatorWithUsage[];
  isLoading: boolean;
  createCreator: (
    data: {
      name: string;
      distinguishingText?: string | null;
      links?: EntityLinkInput[];
      aliases?: string[];
      adult?: boolean | null;
    },
    cover?: BannerChange
  ) => Promise<CreatorWithUsage>;
  updateCreator: (
    id: number,
    data: {
      name?: string;
      distinguishingText?: string | null;
      iconPath?: string | null;
      links?: EntityLinkInput[];
      aliases?: string[];
      adult?: boolean | null;
    },
    cover?: BannerChange
  ) => Promise<void>;
  deleteCreator: (id: number) => Promise<void>;
  refresh: () => Promise<void>;
}

/**
 * クリエイターマスタ（/master/creators）。
 *
 * 変更後は一覧だけでなく master-data も取り直す — プラン・契約の作者の選択肢は
 * `useMasterData().creatorsWithId` から引く（usePlatforms と同じ）
 */
export function useCreators(): UseCreatorsReturn {
  const { refresh: refreshMasterData } = useMasterData();
  const [creators, setCreators] = useState<CreatorWithUsage[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchCreators = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.getCreators();
      setCreators(data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCreators();
  }, [fetchCreators]);

  const refresh = useCallback(async () => {
    await Promise.all([fetchCreators(), refreshMasterData()]);
  }, [fetchCreators, refreshMasterData]);

  const createCreator = useCallback(
    async (
      data: {
        name: string;
        distinguishingText?: string | null;
        links?: EntityLinkInput[];
        aliases?: string[];
        adult?: boolean | null;
      },
      cover?: BannerChange
    ): Promise<CreatorWithUsage> => {
      // 本体の保存に失敗したら何も変わっていないので、取り直さずそのまま投げる
      const creator = await api.createCreator(data);
      try {
        if (cover?.kind === 'set') await api.uploadCreatorCover(creator.id, cover.file);
      } finally {
        // 画像が失敗しても、作成済みのクリエイターは画面に出す
        await refresh();
      }
      return creator;
    },
    [refresh]
  );

  const updateCreator = useCallback(
    async (
      id: number,
      data: {
        name?: string;
        distinguishingText?: string | null;
        iconPath?: string | null;
        links?: EntityLinkInput[];
        aliases?: string[];
        adult?: boolean | null;
      },
      cover?: BannerChange
    ) => {
      await api.updateCreator(id, data);
      try {
        if (cover?.kind === 'set') await api.uploadCreatorCover(id, cover.file);
        else if (cover?.kind === 'clear') await api.deleteCreatorCover(id);
      } finally {
        await refresh();
      }
    },
    [refresh]
  );

  const deleteCreator = useCallback(
    async (id: number) => {
      await api.deleteCreator(id);
      await refresh();
    },
    [refresh]
  );

  return {
    creators,
    isLoading,
    createCreator,
    updateCreator,
    deleteCreator,
    refresh
  };
}

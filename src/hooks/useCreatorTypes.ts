import { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import type { CreatorTypeWithUsage, CreateCreatorTypeInput } from '../services/api';
import { useMasterData } from '../contexts/useMasterData';

interface UseCreatorTypesReturn {
  creatorTypes: CreatorTypeWithUsage[];
  isLoading: boolean;
  error: string | null;
  createCreatorType: (data: CreateCreatorTypeInput) => Promise<CreatorTypeWithUsage>;
  /** 改名は名前のみ（id は作成後変更不可） */
  updateCreatorType: (id: string, data: { name: string }) => Promise<void>;
  deleteCreatorType: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

/**
 * 役割マスタ（/master/creator-types）。usePlatforms と同型。
 *
 * 変更後は一覧だけでなく master-data も取り直す — 取り込みダイアログやクレジット欄の
 * 役割 Select は `useMasterData().creatorTypes` から引くので、ここで足した役割が出るように
 */
export function useCreatorTypes(): UseCreatorTypesReturn {
  const { refresh: refreshMasterData } = useMasterData();
  const [creatorTypes, setCreatorTypes] = useState<CreatorTypeWithUsage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    try {
      setCreatorTypes(await api.getCreatorTypes());
      setError(null);
    } catch (e) {
      setCreatorTypes([]);
      setError(e instanceof Error ? e.message : '役割一覧の取得に失敗しました');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const afterChange = useCallback(async () => {
    await fetchAll();
    await refreshMasterData();
  }, [fetchAll, refreshMasterData]);

  // 更新系は握り潰さない。409（重複 / 使用中 / 起動時投入）の理由を呼び出し側が文言にする
  const createCreatorType = useCallback(
    async (data: CreateCreatorTypeInput) => {
      const created = await api.createCreatorType(data);
      await afterChange();
      return created;
    },
    [afterChange]
  );

  const updateCreatorType = useCallback(
    async (id: string, data: { name: string }) => {
      await api.updateCreatorType(id, data);
      await afterChange();
    },
    [afterChange]
  );

  const deleteCreatorType = useCallback(
    async (id: string) => {
      await api.deleteCreatorType(id);
      await afterChange();
    },
    [afterChange]
  );

  return {
    creatorTypes,
    isLoading,
    error,
    createCreatorType,
    updateCreatorType,
    deleteCreatorType,
    refresh: fetchAll
  };
}

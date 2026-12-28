import { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import type { SubscriptionContract, SubscriptionContractInput } from '../services/api';

interface UseSubscriptionContractsReturn {
  contracts: SubscriptionContract[];
  isLoading: boolean;
  /** 取得に失敗した理由。非 admin の 403 を「0件」と区別するために持つ */
  error: string | null;
  createContract: (data: SubscriptionContractInput) => Promise<void>;
  /** PUT は全項目の置き換え。現在の行の全項目 + 差し替えたい項目を渡すこと */
  updateContract: (id: number, data: SubscriptionContractInput) => Promise<void>;
  deleteContract: (id: number) => Promise<void>;
}

export function useSubscriptionContracts(): UseSubscriptionContractsReturn {
  const [contracts, setContracts] = useState<SubscriptionContract[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchContracts = useCallback(async () => {
    setIsLoading(true);
    try {
      setContracts(await api.getSubscriptionContracts());
      setError(null);
    } catch (e) {
      setContracts([]);
      setError(e instanceof Error ? e.message : 'サブスク契約の取得に失敗しました');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchContracts();
  }, [fetchContracts]);

  // 更新系は握り潰さない。排他違反(400) / 期間重複(409) の理由を
  // 呼び出し側（フォームダイアログ）が受け取って入力を残したまま表示する
  const createContract = useCallback(
    async (data: SubscriptionContractInput) => {
      await api.createSubscriptionContract(data);
      await fetchContracts();
    },
    [fetchContracts]
  );

  const updateContract = useCallback(
    async (id: number, data: SubscriptionContractInput) => {
      await api.updateSubscriptionContract(id, data);
      await fetchContracts();
    },
    [fetchContracts]
  );

  const deleteContract = useCallback(
    async (id: number) => {
      await api.deleteSubscriptionContract(id);
      await fetchContracts();
    },
    [fetchContracts]
  );

  return { contracts, isLoading, error, createContract, updateContract, deleteContract };
}

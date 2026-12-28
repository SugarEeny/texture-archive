import { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import type { RoleAlias, CreateRoleAliasInput, UpdateRoleAliasInput } from '../services/api';

interface UseRoleAliasesReturn {
  aliases: RoleAlias[];
  isLoading: boolean;
  error: string | null;
  /** 絞り込み中のプラットフォーム。null は全件 */
  platformId: number | null;
  setPlatformId: (id: number | null) => void;
  createRoleAlias: (data: CreateRoleAliasInput) => Promise<void>;
  /** platformId は変更不可（鍵の一部）。変えたければ削除して作り直す */
  updateRoleAlias: (id: number, data: UpdateRoleAliasInput) => Promise<void>;
  deleteRoleAlias: (id: number) => Promise<void>;
  refresh: () => Promise<void>;
}

/** 役割表記の対応表（/master/role-aliases）。プラットフォームで絞り込める一覧 + CRUD */
export function useRoleAliases(initialPlatformId: number | null = null): UseRoleAliasesReturn {
  const [platformId, setPlatformId] = useState<number | null>(initialPlatformId);
  const [aliases, setAliases] = useState<RoleAlias[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    try {
      setAliases(await api.getRoleAliases(platformId ?? undefined));
      setError(null);
    } catch (e) {
      setAliases([]);
      setError(e instanceof Error ? e.message : '役割の対応の取得に失敗しました');
    } finally {
      setIsLoading(false);
    }
  }, [platformId]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  // 更新系は握り潰さない。409（同じ鍵）の理由を呼び出し側が文言にする
  const createRoleAlias = useCallback(
    async (data: CreateRoleAliasInput) => {
      await api.createRoleAlias(data);
      await fetchAll();
    },
    [fetchAll]
  );

  const updateRoleAlias = useCallback(
    async (id: number, data: UpdateRoleAliasInput) => {
      await api.updateRoleAlias(id, data);
      await fetchAll();
    },
    [fetchAll]
  );

  const deleteRoleAlias = useCallback(
    async (id: number) => {
      await api.deleteRoleAlias(id);
      await fetchAll();
    },
    [fetchAll]
  );

  return {
    aliases,
    isLoading,
    error,
    platformId,
    setPlatformId,
    createRoleAlias,
    updateRoleAlias,
    deleteRoleAlias,
    refresh: fetchAll
  };
}

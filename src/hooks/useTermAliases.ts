import { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import type {
  TermAlias,
  SiteTermKind,
  CreateTermAliasInput,
  UpdateTermAliasInput
} from '../services/api';

interface UseTermAliasesReturn {
  aliases: TermAlias[];
  isLoading: boolean;
  error: string | null;
  /** 絞り込み中のプラットフォーム。null は全件 */
  platformId: number | null;
  setPlatformId: (id: number | null) => void;
  createTermAlias: (data: CreateTermAliasInput) => Promise<void>;
  /** platformId / kind は変更不可（鍵の一部）。変えたければ削除して作り直す */
  updateTermAlias: (id: number, data: UpdateTermAliasInput) => Promise<void>;
  deleteTermAlias: (id: number) => Promise<void>;
  refresh: () => Promise<void>;
}

/**
 * 用語対応表（作品形式 / レーティング。/master/role-aliases の他タブ）。
 * useRoleAliases と同型（プラットフォームで絞り込める一覧 + CRUD）だが、kind ごとに種目が分かれる
 */
export function useTermAliases(
  kind: SiteTermKind,
  initialPlatformId: number | null = null
): UseTermAliasesReturn {
  const [platformId, setPlatformId] = useState<number | null>(initialPlatformId);
  const [aliases, setAliases] = useState<TermAlias[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    try {
      setAliases(await api.getTermAliases({ kind, platformId: platformId ?? undefined }));
      setError(null);
    } catch (e) {
      setAliases([]);
      setError(e instanceof Error ? e.message : '対応の取得に失敗しました');
    } finally {
      setIsLoading(false);
    }
  }, [kind, platformId]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  // 更新系は握り潰さない。409（同じ鍵）の理由を呼び出し側が文言にする
  const createTermAlias = useCallback(
    async (data: CreateTermAliasInput) => {
      await api.createTermAlias(data);
      await fetchAll();
    },
    [fetchAll]
  );

  const updateTermAlias = useCallback(
    async (id: number, data: UpdateTermAliasInput) => {
      await api.updateTermAlias(id, data);
      await fetchAll();
    },
    [fetchAll]
  );

  const deleteTermAlias = useCallback(
    async (id: number) => {
      await api.deleteTermAlias(id);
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
    createTermAlias,
    updateTermAlias,
    deleteTermAlias,
    refresh: fetchAll
  };
}

import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import type { StorageOverview } from '../services/api/storageApi';

export interface UseStorageOverviewResult {
  overview: StorageOverview | null;
  isLoading: boolean;
  error: string | null;
  /** サーバー側キャッシュをそのまま使って取り直す */
  reload: () => Promise<void>;
  /** キャッシュを捨てて実ディスクを走査し直す（重い） */
  rescan: () => Promise<void>;
}

/**
 * ストレージ概要の取得。
 * 走査はサーバー側でキャッシュされるため、既定は reload（安い）で、
 * 明示的な再スキャンだけが force を投げる。
 */
export function useStorageOverview(): UseStorageOverviewResult {
  const [overview, setOverview] = useState<StorageOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force: boolean) => {
    setIsLoading(true);
    setError(null);
    try {
      setOverview(await api.getStorageOverview(force ? { force: true } : undefined));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ストレージ情報の取得に失敗しました');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const reload = useCallback(() => load(false), [load]);
  const rescan = useCallback(() => load(true), [load]);

  return { overview, isLoading, error, reload, rescan };
}

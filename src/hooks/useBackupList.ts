import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import type { BackupFileInfo } from '../services/api/backupsApi';

interface UseBackupListReturn {
  backups: BackupFileInfo[];
  /** 初回の取得中。再取得中は古い一覧を出したままにする（行が消えて戻るちらつきを避ける） */
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/** サーバーに残っている控え（`data/backups/`）の一覧。復元の後に `refresh` で直前の控えを映す */
export function useBackupList(): UseBackupListReturn {
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setBackups(await api.listBackups());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '控えの一覧を取得できませんでした');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { backups, isLoading, error, refresh };
}

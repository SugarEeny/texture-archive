import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import type { StorageCleanupTargets } from '../services/api/storageApi';

export interface UseStorageCleanupResult {
  targets: StorageCleanupTargets | null;
  isLoading: boolean;
  /** 削除実行中。ボタンの二度押し防止に使う */
  busy: boolean;
  error: string | null;
  /** 直前の削除でサーバーが安全のためスキップした件数 */
  skippedCount: number;
  selectedStagingIds: number[];
  toggleStaging: (contentId: number) => void;
  reload: () => Promise<void>;
  deletePageCache: () => Promise<void>;
  deleteStaging: () => Promise<void>;
  deleteTranscode: () => Promise<void>;
  deleteInboxThumbnails: () => Promise<void>;
  deleteInboxProfileImages: () => Promise<void>;
  deleteInboxFiles: () => Promise<void>;
}

/**
 * 削除候補の取得と 4 種の削除実行。
 * onChanged は削除成功時に呼ぶ（容量サマリ側も古くなるため再取得させる）。
 * 安定した参照を渡すこと（呼び出し側で useCallback する）。
 */
export function useStorageCleanup(onChanged: () => void): UseStorageCleanupResult {
  const [targets, setTargets] = useState<StorageCleanupTargets | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skippedCount, setSkippedCount] = useState(0);
  const [selectedStagingIds, setSelectedStagingIds] = useState<number[]>([]);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      setTargets(await api.getStorageCleanupTargets());
    } catch (e) {
      setError(e instanceof Error ? e.message : '削除候補の取得に失敗しました');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** 削除処理の共通枠。成功時のみ候補を取り直し、呼び出し側へ通知する */
  const run = useCallback(
    async (action: () => Promise<void>) => {
      setBusy(true);
      setError(null);
      setSkippedCount(0);
      try {
        await action();
        await load();
        onChanged();
      } catch (e) {
        setError(e instanceof Error ? e.message : '削除に失敗しました');
      } finally {
        setBusy(false);
      }
    },
    [load, onChanged]
  );

  const toggleStaging = useCallback((contentId: number) => {
    setSelectedStagingIds((prev) =>
      prev.includes(contentId) ? prev.filter((id) => id !== contentId) : [...prev, contentId]
    );
  }, []);

  const deletePageCache = useCallback(
    () =>
      run(async () => {
        await api.deletePageCache();
      }),
    [run]
  );

  const deleteStaging = useCallback(
    () =>
      run(async () => {
        const result = await api.deleteStagingLeftovers(selectedStagingIds);
        // サーバーは削除直前に再判定するため、指定しても消えないものがあり得る
        setSkippedCount(result.skipped.length);
        setSelectedStagingIds([]);
      }),
    [run, selectedStagingIds]
  );

  const deleteTranscode = useCallback(
    () =>
      run(async () => {
        await api.deleteTranscodeLeftovers();
      }),
    [run]
  );

  const deleteInboxThumbnails = useCallback(
    () =>
      run(async () => {
        await api.deleteInboxThumbnailOrphans();
      }),
    [run]
  );

  const deleteInboxProfileImages = useCallback(
    () =>
      run(async () => {
        await api.deleteInboxProfileImageOrphans();
      }),
    [run]
  );

  const deleteInboxFiles = useCallback(
    () =>
      run(async () => {
        await api.deleteInboxFileLeftovers();
      }),
    [run]
  );

  return {
    targets,
    isLoading,
    busy,
    error,
    skippedCount,
    selectedStagingIds,
    toggleStaging,
    reload: load,
    deletePageCache,
    deleteStaging,
    deleteTranscode,
    deleteInboxThumbnails,
    deleteInboxProfileImages,
    deleteInboxFiles
  };
}

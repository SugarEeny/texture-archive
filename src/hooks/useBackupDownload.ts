import { useCallback, useState } from 'react';
import { api } from '../services/api';
import { triggerBlobDownload } from '../utils/triggerBlobDownload';

interface UseBackupDownloadReturn {
  /** 取得中の控えの名前。行のボタンの disabled と「取得中…」表示に使う */
  downloadingName: string | null;
  error: string | null;
  download: (name: string) => Promise<void>;
}

/** サーバーにある控えをブラウザのダウンロードに流す（`useExportDownload` と同じ形） */
export function useBackupDownload(): UseBackupDownloadReturn {
  const [downloadingName, setDownloadingName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = useCallback(async (name: string) => {
    setError(null);
    setDownloadingName(name);
    try {
      const { blob, filename } = await api.downloadBackup(name);
      triggerBlobDownload(blob, filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : '控えの取得に失敗しました');
    } finally {
      setDownloadingName(null);
    }
  }, []);

  return { downloadingName, error, download };
}

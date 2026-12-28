import { useCallback, useState } from 'react';
import { api } from '../services/api';
import { triggerBlobDownload } from '../utils/triggerBlobDownload';

interface UseExportDownloadReturn {
  /** 取得中の種別 id。ボタンの disabled と「生成中…」表示に使う */
  downloadingId: string | null;
  error: string | null;
  download: (kind: string) => Promise<void>;
}

/**
 * エクスポートを取得してブラウザのダウンロードに流す。
 *
 * 種別ごとに状態を持たず「いま実行中の1件」だけを覚える。エクスポートはサーバー側で
 * 一時ファイルを作る処理なので、同時に何本も走らせたい操作ではない。
 */
export function useExportDownload(): UseExportDownloadReturn {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = useCallback(async (kind: string) => {
    setError(null);
    setDownloadingId(kind);
    try {
      const { blob, filename } = await api.downloadExport(kind);
      triggerBlobDownload(blob, filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'エクスポートの取得に失敗しました');
    } finally {
      // finally に置くのが要点。失敗時に戻し忘れるとボタンが永久に disabled になる
      setDownloadingId(null);
    }
  }, []);

  return { downloadingId, error, download };
}

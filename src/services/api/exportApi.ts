import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import { parseContentDispositionFilename } from '../../utils/contentDisposition';

export interface ExportDownload {
  blob: Blob;
  filename: string;
}

export interface ExportApi {
  /**
   * エクスポートを取得する。`kind` はサーバーの `server/helpers/exportKinds.ts` の
   * 宣言と 1:1 で対応する（`db` / `settings`）。
   */
  downloadExport: (kind: string) => Promise<ExportDownload>;
}

export const exportApi: ExportApi = {
  downloadExport: async (kind) => {
    const response = await apiFetch(`${API_BASE}/export/${kind}`);
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new ApiError(response.status, err.error || 'エクスポートの取得に失敗しました');
    }
    const blob = await response.blob();
    // 命名規則をサーバーに一本化するため、ファイル名はヘッダーから受け取る
    const filename =
      parseContentDispositionFilename(response.headers.get('Content-Disposition')) ??
      `ta-export-${kind}`;
    return { blob, filename };
  }
};

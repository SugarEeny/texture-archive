import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import { parseContentDispositionFilename } from '../../utils/contentDisposition';
import type { ExportDownload } from './exportApi';
// サーバ定義をそのまま使う。手で写さない（`src/types/backgroundTasks.ts` と同じ理由）
import type {
  BackupFileInfo,
  BackupValidation,
  RestoreResult
} from '../../../server/helpers/backup/backupDtoTypes';

export type { BackupFileInfo, BackupValidation, RestoreResult };

/**
 * バックアップ（控え）の一覧・ダウンロード・検査・復元。サーバは `server/routes/backups.ts`。
 *
 * 検査（inspect）は `ok:false` でも 200 で返る（画面が理由をそのまま見せる）。
 * 復元は 400（検査で落ちた）/ 409（進行中の処理がある）/ 503（復元中）が `ApiError` になる。
 */
export interface BackupsApi {
  listBackups: () => Promise<BackupFileInfo[]>;
  downloadBackup: (name: string) => Promise<ExportDownload>;
  inspectBackup: (name: string) => Promise<BackupValidation>;
  inspectBackupUpload: (file: File) => Promise<BackupValidation>;
  restoreBackup: (name: string) => Promise<RestoreResult>;
  restoreBackupUpload: (file: File) => Promise<RestoreResult>;
}

async function readJson<T>(response: Response, fallback: string): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    // 400 の本体には検査の details が載っている。UI が描けるよう detail ごと渡す
    throw new ApiError(response.status, body.error ?? fallback, body);
  }
  return body as T;
}

/** `File` を**そのまま**本文に載せる（`masterCsvApi.ts` と同じ。先に読むと巨大な DB をメモリに二重に持つ） */
function postFile(url: string, file: File): Promise<Response> {
  return apiFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file
  });
}

export const backupsApi: BackupsApi = {
  listBackups: async () => {
    const response = await apiFetch(`${API_BASE}/backups`);
    const body = await readJson<{ backups: BackupFileInfo[] }>(
      response,
      '控えの一覧を取得できませんでした'
    );
    return body.backups;
  },

  downloadBackup: async (name) => {
    const response = await apiFetch(`${API_BASE}/backups/${encodeURIComponent(name)}`);
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new ApiError(response.status, err.error || '控えの取得に失敗しました');
    }
    const blob = await response.blob();
    const filename =
      parseContentDispositionFilename(response.headers.get('Content-Disposition')) ?? name;
    return { blob, filename };
  },

  inspectBackup: async (name) => {
    const response = await apiFetch(`${API_BASE}/backups/${encodeURIComponent(name)}/inspect`);
    return readJson<BackupValidation>(response, '控えを検査できませんでした');
  },

  inspectBackupUpload: async (file) => {
    const response = await postFile(`${API_BASE}/backups/inspect`, file);
    return readJson<BackupValidation>(response, 'ファイルを検査できませんでした');
  },

  restoreBackup: async (name) => {
    const response = await apiFetch(`${API_BASE}/backups/${encodeURIComponent(name)}/restore`, {
      method: 'POST'
    });
    return readJson<RestoreResult>(response, '復元に失敗しました');
  },

  restoreBackupUpload: async (file) => {
    const response = await postFile(`${API_BASE}/backups/restore`, file);
    return readJson<RestoreResult>(response, '復元に失敗しました');
  }
};

import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import { parseContentDispositionFilename } from '../../utils/contentDisposition';
import type {
  MasterCsvExportProfile,
  MasterCsvKindId,
  MasterCsvPlanDto
} from '../../types/masterCsv';

export interface MasterCsvDownload {
  blob: Blob;
  filename: string;
}

export interface MasterCsvApi {
  /**
   * CSV を取得する。`ids` を渡すとその行だけ、省略すると全件。
   * `profile` は用途（Excel 用 / その他ツール用）
   */
  downloadMasterCsv: (
    kind: MasterCsvKindId,
    profile: MasterCsvExportProfile,
    ids?: readonly number[]
  ) => Promise<MasterCsvDownload>;
  /** 下見。書き込みは一切しない。検証エラーは 200 の本体で返る */
  previewMasterCsvImport: (kind: MasterCsvKindId, file: File) => Promise<MasterCsvPlanDto>;
  /** 取り込み。`baseline` は下見が返したものをそのまま渡す */
  applyMasterCsvImport: (
    kind: MasterCsvKindId,
    file: File,
    baseline: string,
    options: { backup: boolean }
  ) => Promise<MasterCsvPlanDto>;
}

/**
 * `File` を**そのまま**本文に載せる（`file.text()` を使わない）。
 * ブラウザ側で先に文字列化すると、サーバの文字コード判定が効かなくなり、
 * Shift_JIS で保存されたファイルが化けたまま届く。
 */
async function postCsv(
  url: string,
  file: File,
  headers: Record<string, string>
): Promise<MasterCsvPlanDto> {
  const response = await apiFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/csv', ...headers },
    body: file
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    // 400 の本体には行ごとのエラーが載っている。UI が描き直せるよう detail ごと渡す
    throw new ApiError(response.status, body.error ?? 'CSV の処理に失敗しました', body);
  }
  return body as MasterCsvPlanDto;
}

export const masterCsvApi: MasterCsvApi = {
  downloadMasterCsv: async (kind, profile, ids) => {
    // ID は数千件になり得て URL では運べないので、本文に載せる
    const response = ids
      ? await apiFetch(`${API_BASE}/master-csv/${kind}/export`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids, profile })
        })
      : await apiFetch(`${API_BASE}/master-csv/${kind}?profile=${profile}`);
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new ApiError(response.status, err.error || 'CSV の書き出しに失敗しました');
    }
    const blob = await response.blob();
    // 命名規則をサーバーに一本化するため、ファイル名はヘッダーから受け取る
    const filename =
      parseContentDispositionFilename(response.headers.get('Content-Disposition')) ??
      `ta-${kind}.csv`;
    return { blob, filename };
  },

  previewMasterCsvImport: (kind, file) =>
    postCsv(`${API_BASE}/master-csv/${kind}/preview`, file, {}),

  applyMasterCsvImport: (kind, file, baseline, options) =>
    postCsv(`${API_BASE}/master-csv/${kind}/import?backup=${options.backup ? '1' : '0'}`, file, {
      'X-Master-Csv-Baseline': baseline
    })
};

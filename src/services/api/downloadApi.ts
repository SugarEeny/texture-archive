import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';

/**
 * 作品ファイルのダウンロード。
 *
 * 他の API と違い fetch でデータを取らない。URL を組み立てて `<a download>` に
 * 渡すのがこのモジュールの役目で、実際の転送はブラウザの DL マネージャが行う
 * （作品は数 GB になり得るので blob 化できない。→ `src/utils/triggerUrlDownload.ts`）。
 *
 * その代わり、開始前に HEAD で叩いて失敗を先に検知する。これが無いと
 * 直リンクではエラー JSON がファイルとして落ち、アプリ側は成否を知れない。
 */

export interface DownloadPreflight {
  /** Content-Length。取れなければ null */
  size: number | null;
}

export interface DownloadApi {
  preflightDownload: (url: string) => Promise<DownloadPreflight>;
}

/** 作品ダウンロードの URL。`items` は `src/utils/downloadSelection.ts` が組み立てる */
export function buildContentDownloadUrl(contentId: number, items?: string): string {
  const base = `${API_BASE}/contents/${contentId}/download`;
  if (!items) return base;
  return `${base}?${new URLSearchParams({ items }).toString()}`;
}

/** cbz/zip 内の1エントリを落とす URL */
export function buildArchiveEntryDownloadUrl(
  contentId: number,
  fileIndex: number,
  entryName: string
): string {
  const query = new URLSearchParams({ fileIndex: String(fileIndex), name: entryName });
  return `${API_BASE}/contents/${contentId}/download/entry?${query.toString()}`;
}

const MESSAGE_BY_STATUS: Record<number, string> = {
  400: 'ダウンロードの指定が不正です',
  403: 'この作品をダウンロードする権限がありません',
  404: 'ダウンロードできるファイルが見つかりません'
};

export const downloadApi: DownloadApi = {
  preflightDownload: async (url) => {
    const response = await apiFetch(url, { method: 'HEAD' });
    if (!response.ok) {
      throw new Error(MESSAGE_BY_STATUS[response.status] ?? 'ダウンロードを開始できませんでした');
    }
    const length = response.headers.get('Content-Length');
    return { size: length ? Number(length) : null };
  }
};

export const { preflightDownload } = downloadApi;

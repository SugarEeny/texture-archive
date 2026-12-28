import type { BookmarkCarryPreviewResponse } from '../../../server/helpers/bookmarkCarry/bookmarkCarryTypes';
import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';

/** 編集の確定前に送る、スロットごとの「残すファイル」と「新しいファイル」 */
export interface BookmarkCarryPreviewBody {
  slots: {
    contentId: number;
    keep: { fileIndex: number; entryName: string | null }[] | null;
    newFiles: { name: string }[];
  }[];
}

export interface BookmarkCarryApi {
  /** 確定した場合のブックマークの行方を予測する（POST /contents/:id/bookmark-carry-preview。何も書かない） */
  getBookmarkCarryPreview: (
    contentId: number,
    body: BookmarkCarryPreviewBody
  ) => Promise<BookmarkCarryPreviewResponse>;
}

export const bookmarkCarryApi: BookmarkCarryApi = {
  getBookmarkCarryPreview: async (contentId, body) => {
    const r = await apiFetch(`${API_BASE}/contents/${contentId}/bookmark-carry-preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw await toApiError(r, 'ブックマークの行方を確かめられませんでした');
    return r.json();
  }
};

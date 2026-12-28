import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';

/** タグ画像の登録・コピー・解除（マスタ編集用） */
export interface TagIconApi {
  uploadTagIcon: (id: number, file: File) => Promise<void>;
  /** 作品のサムネイルをコピーして画像にする（作品を消しても残る） */
  setTagIconFromContent: (id: number, contentId: number) => Promise<void>;
  removeTagIcon: (id: number) => Promise<void>;
}

async function assertOk(response: Response, fallback: string): Promise<void> {
  if (response.ok) return;
  const err = await response.json().catch(() => ({}));
  throw new ApiError(response.status, err.error || fallback);
}

export const tagIconApi: TagIconApi = {
  uploadTagIcon: async (id, file) => {
    const response = await apiFetch(`${API_BASE}/tags/${id}/icon`, { method: 'POST', body: file });
    await assertOk(response, 'タグ画像のアップロードに失敗しました');
  },

  setTagIconFromContent: async (id, contentId) => {
    const response = await apiFetch(`${API_BASE}/tags/${id}/icon/from-content`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentId })
    });
    await assertOk(response, '作品からのタグ画像の設定に失敗しました');
  },

  removeTagIcon: async (id) => {
    const response = await apiFetch(`${API_BASE}/tags/${id}/icon`, { method: 'DELETE' });
    await assertOk(response, 'タグ画像の解除に失敗しました');
  }
};

import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';
import type { PeopleThumbnail } from './types';

/** `GET /tags/overview` の 1 件（作品 0 件のタグは返らない） */
export interface TagOverviewItem {
  id: number;
  title: string;
  categoryId: number | null;
  iconPath: string | null;
  adult: boolean;
  contentCount: number;
  thumbnails: PeopleThumbnail[];
}

/** `GET /tags/:id/profile` */
export interface TagProfile {
  id: number;
  title: string;
  categoryId: number | null;
  iconPath: string | null;
  adult: boolean;
  totalCount: number;
  parents: { id: number; title: string }[];
  aliases: string[];
}

/** 統合・分割で消えたタグの引き継ぎ先（`GET /tags/:id/profile` の 404 本体の `redirect`）。引き継ぎ先は title 順 */
export interface TagRedirect {
  fromTitle: string;
  to: { id: number; title: string }[];
}

/** 個別ページを開いたタグが統合・分割で消えていた（ページが引き継ぎ先へ辿る） */
export class TagRedirectedError extends Error {
  constructor(public readonly redirect: TagRedirect) {
    super(`タグ「${redirect.fromTitle}」は統合・分割されました`);
    this.name = 'TagRedirectedError';
  }
}

export interface TagIconCandidate {
  contentId: number;
  title: string;
  contentTypeId: string;
  /** null の作品は画像にできない */
  thumbnailUrl: string | null;
}

export interface TagIconCandidates {
  total: number;
  items: TagIconCandidate[];
}

export interface TagCatalogApi {
  getTagOverview: () => Promise<TagOverviewItem[]>;
  getTagProfile: (id: number) => Promise<TagProfile>;
  getTagIconCandidates: (id: number) => Promise<TagIconCandidates>;
}

export const tagCatalogApi: TagCatalogApi = {
  getTagOverview: async () => {
    const response = await apiFetch(`${API_BASE}/tags/overview`);
    if (!response.ok) throw new Error('タグ一覧の取得に失敗しました');
    return response.json();
  },

  getTagProfile: async (id) => {
    const response = await apiFetch(`${API_BASE}/tags/${id}/profile`);
    if (!response.ok) {
      if (response.status === 404) {
        const body = (await response.json().catch(() => null)) as { redirect?: TagRedirect } | null;
        if (body?.redirect) throw new TagRedirectedError(body.redirect);
      }
      throw new Error('タグ情報の取得に失敗しました');
    }
    return response.json();
  },

  getTagIconCandidates: async (id) => {
    const response = await apiFetch(`${API_BASE}/tags/${id}/icon-candidates`);
    if (!response.ok) throw new Error('画像候補の取得に失敗しました');
    return response.json();
  }
};

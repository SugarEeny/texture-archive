import type {
  ContentRelationsPayload,
  RelationInput,
  RelationPatch,
  RelationUrlMatch
} from '../../types/contentRelation';
import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';

/** 作品の関連付け。書き込みは admin 限定。応答は作品詳細へそのまま差し込める形 */
export interface RelationsApi {
  addRelation: (contentId: number, input: RelationInput) => Promise<ContentRelationsPayload>;
  updateRelation: (
    contentId: number,
    relationId: number,
    patch: RelationPatch
  ) => Promise<ContentRelationsPayload>;
  removeRelation: (contentId: number, relationId: number) => Promise<ContentRelationsPayload>;
  /** 同じ URL を持つ登録済みの作品（未所持として登録する前の確認用） */
  findUrlMatches: (url: string) => Promise<RelationUrlMatch[]>;
}

async function readJson<T>(response: Response, fallback: string): Promise<T> {
  if (!response.ok) throw await toApiError(response, fallback);
  return response.json();
}

const jsonRequest = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export const relationsApi: RelationsApi = {
  addRelation: async (contentId, input) =>
    readJson(
      await apiFetch(`${API_BASE}/contents/${contentId}/relations`, jsonRequest('POST', input)),
      '関連付けを追加できませんでした'
    ),

  updateRelation: async (contentId, relationId, patch) =>
    readJson(
      await apiFetch(
        `${API_BASE}/contents/${contentId}/relations/${relationId}`,
        jsonRequest('PATCH', patch)
      ),
      '関連付けを変更できませんでした'
    ),

  removeRelation: async (contentId, relationId) =>
    readJson(
      await apiFetch(`${API_BASE}/contents/${contentId}/relations/${relationId}`, {
        method: 'DELETE'
      }),
      '関連付けを解除できませんでした'
    ),

  findUrlMatches: async (url) => {
    const body = await readJson<{ matches: RelationUrlMatch[] }>(
      await apiFetch(`${API_BASE}/relation-url-matches?url=${encodeURIComponent(url)}`),
      '同じ URL の作品を調べられませんでした'
    );
    return body.matches;
  }
};

import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
// 境界を跨ぐ型は写さず import する（src/types/backgroundTasks.ts 等と同じ取り決め）。
// レスポンス・リクエストの形はサーバの型が唯一の正で、フロント側で二重定義しない
import type {
  EntityMergeKind,
  EntityMergeInput,
  EntityMergePreview
} from '../../../server/helpers/entityMerge/types';

export type { EntityMergeKind, EntityMergePreview };
/** リクエスト body。サーバ側の呼び名は `EntityMergeInput` だが、クライアント側は送信物として扱う */
export type EntityMergeBody = EntityMergeInput;

/** 内部の種別 ↔ URL の複数形セグメント（`server/routes/entityMerge.ts` と対応） */
const SEGMENT_BY_KIND: Record<EntityMergeKind, string> = {
  creator: 'creators',
  publisher: 'publishers',
  series: 'series',
  platform: 'platforms'
};

export interface EntityMergeApi {
  previewEntityMerge: (kind: EntityMergeKind, body: EntityMergeBody) => Promise<EntityMergePreview>;
  applyEntityMerge: (kind: EntityMergeKind, body: EntityMergeBody) => Promise<EntityMergePreview>;
}

async function postMerge(path: string, body: EntityMergeBody, failMessage: string) {
  const response = await apiFetch(`${API_BASE}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    // サーバは 400 に issues、409 に該当プラン名等を添えることがある。呼び出し側が使えるよう detail に載せる
    const { error, ...detail } = await response.json();
    throw new ApiError(response.status, error || failMessage, detail);
  }
  return response.json();
}

export const entityMergeApi: EntityMergeApi = {
  previewEntityMerge: (kind, body) =>
    postMerge(`${SEGMENT_BY_KIND[kind]}/merge/preview`, body, '統合の下見に失敗しました'),

  applyEntityMerge: (kind, body) =>
    postMerge(`${SEGMENT_BY_KIND[kind]}/merge`, body, '統合に失敗しました')
};

import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';

/** 役割（CreatorType）。builtin（起動時投入の 5 種）は削除不可で、改名だけできる */
export interface CreatorType {
  id: string;
  name: string;
  builtin: boolean;
}

/**
 * 件数込みの形。GET / POST / PUT が全てこの 1 形を返す（作成直後は 0 / 0）。
 * usageCount = 割当（ContentCreatorAssignment）/ aliasCount = 役割対応表の参照
 */
export interface CreatorTypeWithUsage extends CreatorType {
  usageCount: number;
  aliasCount: number;
}

/** id は `^[a-z0-9-]{1,32}$`（形式の検証はフォーム側）。作成後は変更できない */
export interface CreateCreatorTypeInput {
  id: string;
  name: string;
}

/**
 * 役割マスタの CRUD（/master/creator-types）。
 *
 * 一覧の GET はこの口だけ（`/master-data` の creatorTypes は builtin も件数も持たない）。
 * DELETE の 409 は「起動時投入」と「使用中」を detail（`builtin` / `usageCount` + `aliasCount`）で
 * 出し分けられる。
 */
export interface CreatorTypeApi {
  getCreatorTypes: () => Promise<CreatorTypeWithUsage[]>;
  createCreatorType: (data: CreateCreatorTypeInput) => Promise<CreatorTypeWithUsage>;
  /** 改名は名前のみ。body に id を含めるとサーバは 400 */
  updateCreatorType: (id: string, data: { name: string }) => Promise<CreatorTypeWithUsage>;
  deleteCreatorType: (id: string) => Promise<void>;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export const creatorTypeApi: CreatorTypeApi = {
  getCreatorTypes: async () => {
    const r = await apiFetch(`${API_BASE}/creator-types`);
    if (!r.ok) throw await toApiError(r, '役割一覧の取得に失敗しました');
    return r.json();
  },

  createCreatorType: async (data) => {
    const r = await apiFetch(`${API_BASE}/creator-types`, jsonInit('POST', data));
    if (!r.ok) throw await toApiError(r, '役割の作成に失敗しました');
    return r.json();
  },

  updateCreatorType: async (id, data) => {
    const r = await apiFetch(`${API_BASE}/creator-types/${id}`, jsonInit('PUT', data));
    if (!r.ok) throw await toApiError(r, '役割の更新に失敗しました');
    return r.json();
  },

  deleteCreatorType: async (id) => {
    const r = await apiFetch(`${API_BASE}/creator-types/${id}`, { method: 'DELETE' });
    if (!r.ok) throw await toApiError(r, '役割の削除に失敗しました');
  }
};

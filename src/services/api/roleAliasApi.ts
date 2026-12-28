import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';

/**
 * 採録の役割表記（サイトの見出しそのまま）→ CreatorType の対応表。鍵は (platformId, sourceRole)。
 * platform / creatorType は表示用の名前（id だけでは管理表が読めない）
 */
export interface RoleAlias {
  id: number;
  platformId: number;
  platform: string;
  sourceRole: string;
  creatorTypeId: string;
  creatorType: string;
}

export interface CreateRoleAliasInput {
  platformId: number;
  sourceRole: string;
  creatorTypeId: string;
}

/** platformId は変更不可（変えたければ削除して作り直す）。サーバは含めると 400 */
export interface UpdateRoleAliasInput {
  sourceRole?: string;
  creatorTypeId?: string;
}

/** 役割対応表のマスタ CRUD（/master/role-aliases）。「覚える」一括 upsert は inboxApi 側 */
export interface RoleAliasApi {
  getRoleAliases: (platformId?: number) => Promise<RoleAlias[]>;
  createRoleAlias: (data: CreateRoleAliasInput) => Promise<RoleAlias>;
  updateRoleAlias: (id: number, data: UpdateRoleAliasInput) => Promise<RoleAlias>;
  deleteRoleAlias: (id: number) => Promise<void>;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export const roleAliasApi: RoleAliasApi = {
  getRoleAliases: async (platformId) => {
    const qs = platformId !== undefined ? `?platformId=${platformId}` : '';
    const r = await apiFetch(`${API_BASE}/role-aliases${qs}`);
    if (!r.ok) throw await toApiError(r, '役割の対応の取得に失敗しました');
    return r.json();
  },

  createRoleAlias: async (data) => {
    const r = await apiFetch(`${API_BASE}/role-aliases`, jsonInit('POST', data));
    if (!r.ok) throw await toApiError(r, '役割の対応の作成に失敗しました');
    return r.json();
  },

  updateRoleAlias: async (id, data) => {
    const r = await apiFetch(`${API_BASE}/role-aliases/${id}`, jsonInit('PUT', data));
    if (!r.ok) throw await toApiError(r, '役割の対応の更新に失敗しました');
    return r.json();
  },

  deleteRoleAlias: async (id) => {
    const r = await apiFetch(`${API_BASE}/role-aliases/${id}`, { method: 'DELETE' });
    if (!r.ok) throw await toApiError(r, '役割の対応の削除に失敗しました');
  }
};

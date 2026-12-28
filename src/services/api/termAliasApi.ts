import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';

/** 用語対応表の種目。作品形式（サイト表記 → ContentType）/ レーティング（サイト表記 → MaturityRating） */
export type SiteTermKind = 'workFormat' | 'ageRating';

/**
 * 採録の用語表記（サイトの見出しそのまま）→ ContentType / MaturityRating の対応表。
 * 鍵は (platformId, kind, sourceTerm)。platform / target は表示用の名前
 * （target は寄せ先がマスタから消えていると null になる）
 */
export interface TermAlias {
  id: number;
  platformId: number;
  platform: string;
  kind: SiteTermKind;
  sourceTerm: string;
  targetId: string;
  target: string | null;
}

export interface CreateTermAliasInput {
  platformId: number;
  kind: SiteTermKind;
  sourceTerm: string;
  targetId: string;
}

/** platformId / kind は変更不可（変えたければ削除して作り直す）。サーバは含めると 400 */
export interface UpdateTermAliasInput {
  sourceTerm?: string;
  targetId?: string;
}

export interface TermAliasRememberItem {
  platformId: number;
  kind: SiteTermKind;
  sourceTerm: string;
  targetId: string;
}
export type TermAliasRememberOutcome = 'created' | 'updated' | 'unchanged';
export interface TermAliasRememberResult extends TermAliasRememberItem {
  outcome: TermAliasRememberOutcome;
}

/** 用語対応表のマスタ CRUD（/master/role-aliases の作品形式・レーティングタブ） */
export interface TermAliasApi {
  getTermAliases: (params?: { kind?: SiteTermKind; platformId?: number }) => Promise<TermAlias[]>;
  createTermAlias: (data: CreateTermAliasInput) => Promise<TermAlias>;
  updateTermAlias: (id: number, data: UpdateTermAliasInput) => Promise<TermAlias>;
  deleteTermAlias: (id: number) => Promise<void>;
  /** 取り込みダイアログ確定時の「選んだ対応を覚える」。同鍵は後勝ちで畳まれる */
  rememberTermAliases: (items: TermAliasRememberItem[]) => Promise<TermAliasRememberResult[]>;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

/** 渡したものだけクエリに載せる */
function buildTermAliasQuery(params?: { kind?: SiteTermKind; platformId?: number }): string {
  const q = new URLSearchParams();
  if (params?.kind) q.set('kind', params.kind);
  if (params?.platformId !== undefined) q.set('platformId', String(params.platformId));
  const qs = q.toString();
  return qs ? `?${qs}` : '';
}

export const termAliasApi: TermAliasApi = {
  getTermAliases: async (params) => {
    const r = await apiFetch(`${API_BASE}/term-aliases${buildTermAliasQuery(params)}`);
    if (!r.ok) throw await toApiError(r, '用語の対応の取得に失敗しました');
    return r.json();
  },

  createTermAlias: async (data) => {
    const r = await apiFetch(`${API_BASE}/term-aliases`, jsonInit('POST', data));
    if (!r.ok) throw await toApiError(r, '用語の対応の作成に失敗しました');
    return r.json();
  },

  updateTermAlias: async (id, data) => {
    const r = await apiFetch(`${API_BASE}/term-aliases/${id}`, jsonInit('PUT', data));
    if (!r.ok) throw await toApiError(r, '用語の対応の更新に失敗しました');
    return r.json();
  },

  deleteTermAlias: async (id) => {
    const r = await apiFetch(`${API_BASE}/term-aliases/${id}`, { method: 'DELETE' });
    if (!r.ok) throw await toApiError(r, '用語の対応の削除に失敗しました');
  },

  rememberTermAliases: async (items) => {
    const r = await apiFetch(`${API_BASE}/term-aliases/remember`, jsonInit('POST', { items }));
    if (!r.ok) throw await toApiError(r, '用語の対応の記憶に失敗しました');
    const body: { results: TermAliasRememberResult[] } = await r.json();
    return body.results;
  }
};

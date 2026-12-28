import type { PageQuality } from '../../types/pageQuality';
import type {
  ComicInfoResponse,
  ComicInfoPreviewResponse,
  ComicInfoWriteResponse
} from '../../types/comicInfo';
import type { PageAttribute, PageAttributeInput } from '../../types/pageAttribute';
import type {
  DiffGroupEditInput,
  DiffGroupRecomputeInput,
  DiffGroupsRecomputeResponse,
  DiffGroupsResponse
} from '../../types/diffGroups';
import { encodeLayerFlips, type PsdPageLayersResponse } from '../../types/psdLayers';
import { isAbortError } from '../../utils/abortError';
import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';

const json = (body: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

// ── ページ画像 URL バージョン管理 ─────────────────────────────────────────────
// finalize 後に updatedAt が変わると v パラメータが変わり、ブラウザ in-memory cache を破棄する。
// 呼び出し側（Canvas/Slide/VerticalScroll/Thumbnail/usePagePreload 等）は無改修で版管理される。
// この Map はモジュールシングルトン。registerPageVersion と URL ビルダー
// （getContentPageUrl / getVideoFrameUrl）は必ず同一モジュールに置くこと（分断すると版管理が壊れる）。
const pageVersions = new Map<number, string>();

/** contentId に対してページ URL のキャッシュバストバージョンを登録する */
export function registerPageVersion(id: number, updatedAt: string): void {
  const ms = Date.parse(updatedAt);
  pageVersions.set(id, Number.isNaN(ms) ? updatedAt : String(ms));
}

export interface MediaApi {
  getContentPageUrl: (id: number, n: number, q?: PageQuality) => string;
  getVideoFrameUrl: (id: number, fileIndex: number, ms: number) => string;
  getContentPageMetas: (id: number) => Promise<{
    metas: Array<{
      page: number;
      width: number | null;
      height: number | null;
      filePath: string | null;
      fileName: string | null;
    }>;
  }>;
  getContentComicInfo: (id: number) => Promise<ComicInfoResponse>;
  /** DB の内容から組み立てた ComicInfo.xml のプレビュー（cbz には触らない） */
  getComicInfoPreview: (id: number) => Promise<ComicInfoPreviewResponse>;
  /** cbz を作り直して ComicInfo.xml を差し替える */
  writeComicInfo: (
    id: number,
    body: { overwriteForeign?: boolean }
  ) => Promise<ComicInfoWriteResponse>;
  getPageAttributes: (id: number) => Promise<{ attributes: PageAttribute[] }>;
  updatePageAttribute: (
    id: number,
    page: number,
    input: PageAttributeInput
  ) => Promise<PageAttribute>;
  /** :id が子でも家族（本体 + バリアント）全体の差分グループを返す */
  getDiffGroups: (id: number) => Promise<DiffGroupsResponse>;
  /** 人によるグループの手直し（まとめる / 外す）。以後の自動再計算は既定で飛ばされる */
  updateDiffGroups: (id: number, input: DiffGroupEditInput) => Promise<DiffGroupsResponse>;
  /** 家族の差分グループを計算し直す。手直し済みで discardEdits 無しは 409 */
  recomputeDiffGroups: (
    id: number,
    input?: DiffGroupRecomputeInput
  ) => Promise<DiffGroupsRecomputeResponse>;
  /** psd ページのレイヤーの木（上から順）。初回はサーバで抽出するので数秒かかる */
  getPsdLayers: (id: number, n: number, signal?: AbortSignal) => Promise<PsdPageLayersResponse>;
  /** レイヤーのサムネのスプライト。stamp が変わるまでブラウザのキャッシュが効く */
  getPsdLayerThumbsUrl: (id: number, n: number, stamp: string) => string;
  /** 保存時から反転したレイヤーの集合で合成した画像。空集合は呼ばない（統合画像を使う） */
  getPsdLayerCompositeUrl: (
    id: number,
    n: number,
    stamp: string,
    flips: ReadonlySet<number>
  ) => string;
  /**
   * ページ画像の `<img>` が読み込みに失敗したとき、同じ URL を取り直して失敗理由を求める。
   * 2xx（body は読まずに cancel）・通信失敗（fetch 自体が reject）は既定文言、非 2xx は
   * `toApiError` でサーバの文言に倒す。abort（signal）だけは投げ直す（呼び出し側が握って無視する）
   */
  describePageLoadFailure: (url: string, signal?: AbortSignal) => Promise<string>;
}

export const mediaApi: MediaApi = {
  getContentPageUrl: (id, n, q) => {
    const params = new URLSearchParams();
    if (q === 'light' || q === 'thumb') params.set('q', q);
    const v = pageVersions.get(id);
    if (v != null) params.set('v', v);
    const qs = params.toString();
    return `${API_BASE}/contents/${id}/page/${n}${qs ? `?${qs}` : ''}`;
  },

  getVideoFrameUrl: (id, fileIndex, ms) => {
    const v = pageVersions.get(id);
    const ver = v != null ? `&v=${v}` : '';
    return `${API_BASE}/contents/${id}/video/frame?fileIndex=${fileIndex}&t=${ms}${ver}`;
  },

  getContentPageMetas: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/page-metas`);
    if (!r.ok) throw new Error('ページメタの取得に失敗しました');
    return r.json();
  },

  getContentComicInfo: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/comic-info`);
    if (!r.ok) throw new Error('ComicInfo の取得に失敗しました');
    return r.json();
  },

  getComicInfoPreview: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/comic-info/preview`);
    if (!r.ok) throw new Error('ComicInfo のプレビュー取得に失敗しました');
    return r.json();
  },

  writeComicInfo: async (id, body) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/comic-info`, {
      method: 'PUT',
      ...json(body)
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error(
        (err as { error?: string }).error || 'ComicInfo.xml の書き込みに失敗しました'
      );
    }
    return r.json();
  },

  getPageAttributes: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/page-attributes`);
    if (!r.ok) throw new Error('ページ属性の取得に失敗しました');
    return r.json();
  },

  updatePageAttribute: async (id, page, input) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/page-attributes/${page}`, {
      method: 'PUT',
      ...json(input)
    });
    if (!r.ok) throw new Error('ページ属性の更新に失敗しました');
    return r.json();
  },

  getPsdLayers: async (id, n, signal) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/page/${n}/layers`, { signal });
    if (!r.ok) throw await toApiError(r, 'レイヤーの取得に失敗しました');
    return r.json();
  },

  getPsdLayerThumbsUrl: (id, n, stamp) =>
    `${API_BASE}/contents/${id}/page/${n}/layers/thumbs?v=${encodeURIComponent(stamp)}`,

  getPsdLayerCompositeUrl: (id, n, stamp, flips) =>
    `${API_BASE}/contents/${id}/page/${n}/layers/composite?f=${encodeLayerFlips(flips)}&v=${encodeURIComponent(stamp)}`,

  getDiffGroups: async (id) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/diff-groups`);
    if (!r.ok) throw await toApiError(r, '差分グループの取得に失敗しました');
    return r.json();
  },

  updateDiffGroups: async (id, input) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/diff-groups`, {
      method: 'PUT',
      ...json(input)
    });
    if (!r.ok) throw await toApiError(r, '差分グループの修正に失敗しました');
    return r.json();
  },

  recomputeDiffGroups: async (id, input) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/diff-groups/recompute`, {
      method: 'POST',
      ...json(input ?? {})
    });
    if (!r.ok) throw await toApiError(r, '差分グループの再計算に失敗しました');
    return r.json();
  },

  describePageLoadFailure: async (url, signal) => {
    const fallback = 'ページ画像の取得に失敗しました';
    try {
      const r = await apiFetch(url, { signal });
      if (!r.ok) return (await toApiError(r, fallback)).message;
      // 本文（画像バイナリ）は読まない。ステータスだけが要件なので、コネクションは早めに閉じる
      void r.body?.cancel();
      return fallback;
    } catch (error) {
      // DOMException（abort）は環境によって instanceof Error が false になるため name で判定する
      if (isAbortError(error)) throw error;
      return fallback;
    }
  }
};

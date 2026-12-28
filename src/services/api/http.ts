import type { FilterState, SortState } from '../../types/ui';
import { ApiError } from '../apiFetch';
import { localDayStartIso, localNextDayStartIso } from '../../utils/contentsFilter/localDayBounds';

// API Base URL - uses relative path for same-origin requests
export const API_BASE = '/api';

export interface ContentsQueryParams {
  searchQuery?: string;
  filters?: FilterState;
  sort?: SortState;
  page?: number;
  pageSize?: number;
  publisherId?: number;
  creatorId?: number;
  /** creatorId のロール絞り込み（'author' | 'scenario' | 'illust' | 'voice' | 'music'）。creatorId 未指定時は無視される */
  creatorRole?: string;
  seriesId?: number;
  trash?: boolean;
}

export function buildContentsQueryParams(params?: ContentsQueryParams): URLSearchParams {
  const q = new URLSearchParams();
  if (params?.searchQuery) q.set('searchQuery', params.searchQuery);
  if (params?.sort?.length)
    q.set('sort', params.sort.map((s) => `${s.field}:${s.order}`).join(','));
  if (params?.page) q.set('page', params.page.toString());
  if (params?.pageSize) q.set('pageSize', params.pageSize.toString());
  if (params?.publisherId) q.set('publisherId', params.publisherId.toString());
  if (params?.creatorId) q.set('creatorId', params.creatorId.toString());
  if (params?.creatorRole) q.set('creatorRole', params.creatorRole);
  if (params?.seriesId) q.set('seriesId', params.seriesId.toString());
  if (params?.trash) q.set('trash', 'true');

  const f = params?.filters;
  if (f?.contentTypes?.length) q.set('ct', f.contentTypes.join(','));
  if (f?.maturityRatings?.length) q.set('mr', f.maturityRatings.join(','));
  if (f?.platformTypes?.length) q.set('pt', f.platformTypes.join(','));
  if (f?.platformIds?.length) q.set('pid', f.platformIds.join(','));
  if (f?.includeTags?.length) q.set('tag', f.includeTags.join(','));
  if (f?.excludeTags?.length) q.set('notag', f.excludeTags.join(','));
  if (f?.tagMode && f.tagMode !== 'or') q.set('tagMode', f.tagMode);
  if (f?.progress?.length) q.set('progress', f.progress.join(','));
  if (f?.purchaseDateFrom) q.set('pdfrom', f.purchaseDateFrom);
  if (f?.purchaseDateTo) q.set('pdto', f.purchaseDateTo);
  // 時刻つきの購入は端末のタイムゾーンでの日の境目で比べる（server/helpers/purchaseDateFilter.ts）
  const pdfromAt = f?.purchaseDateFrom ? localDayStartIso(f.purchaseDateFrom) : null;
  const pdtoAt = f?.purchaseDateTo ? localNextDayStartIso(f.purchaseDateTo) : null;
  if (pdfromAt) q.set('pdfromAt', pdfromAt);
  if (pdtoAt) q.set('pdtoAt', pdtoAt);
  if (f?.releaseDateFrom) q.set('rdfrom', f.releaseDateFrom);
  if (f?.releaseDateTo) q.set('rdto', f.releaseDateTo);
  if (f?.scoreMin != null) q.set('smin', f.scoreMin.toString());
  if (f?.scoreMax != null) q.set('smax', f.scoreMax.toString());
  if (f?.scoreUnset) q.set('sunset', '1');
  if (f?.priceMin != null) q.set('pmin', f.priceMin.toString());
  if (f?.priceMax != null) q.set('pmax', f.priceMax.toString());
  if (f?.list != null) q.set('list', f.list.toString());

  return q;
}

/**
 * 非 2xx の Response を `ApiError` に写す。
 *
 * サーバの日本語メッセージ（`error`）を message に、それ以外の付随情報（DELETE 409 の
 * usageCount 等）を detail に載せる。呼び出し側は文言ではなく status / detail で分岐できる。
 * 本文が JSON でなければ汎用文言に倒す。
 */
export async function toApiError(r: Response, fallback: string): Promise<ApiError> {
  const body: unknown = await r.json().catch(() => null);
  if (!body || typeof body !== 'object') return new ApiError(r.status, fallback);
  const { error, ...detail } = body as { error?: unknown } & Record<string, unknown>;
  const message = typeof error === 'string' ? error : fallback;
  return new ApiError(r.status, message, Object.keys(detail).length > 0 ? detail : undefined);
}

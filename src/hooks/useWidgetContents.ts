/**
 * 責務: ダッシュボードのウィジェットが持つ URL クエリ文字列から作品一覧を取得する
 * 利用元: src/components/dashboard/widgets/ 配下のウィジェット（ContentListWidget 等）
 * 依存: api.getContents / useContentsCache（'widget:' プレフィックスで相乗り）/ customViewQuery.pickViewQuery
 * 注意: ウィジェットの絞り込み条件は customViewSchema と同じく **URL クエリ文字列そのまま**で持つ。
 *       旧実装は sort をオブジェクトで受けていたためクエリが組み立てられず ID 降順に縮退していた。
 *       同一条件のウィジェットが何枚並んでも API は1回で済むよう、モジュールレベルの
 *       in-flight Promise Map で dedup する（reject 時はキャッシュに残さず再試行できるようにする）。
 */
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { api } from '../services/api';
import { getCache, setCache, clearAllCache } from './useContentsCache';
import { pickViewQuery } from '../utils/customViewQuery';
import { logger } from '../utils/logger';
import { todayParts, type YmdParts } from '../utils/contentsFilter/datePresets';
import { resolveDatePresetParams } from '../utils/contentsFilter/resolveDatePresets';
import { defaultFilterState } from '../types/ui';
import type { Content, FilterState, SortField, SortState } from '../types/ui';
import type { ContentsQueryParams } from '../services/api/http';

export interface UseWidgetContentsOptions {
  /** ウィジェットが持つ URL クエリ文字列。空文字は「絞り込みなし」 */
  query: string;
  limit: number;
  /** false の間はフェッチしない（未選択のウィジェット等） */
  enabled?: boolean;
  /**
   * 自動更新の間隔(秒)。0 / 未指定なら自動更新しない。
   *
   * **本番経路からはまだ渡していない**（widget のスキーマに該当項目が無く、設定 UI も無い）。
   * 「作品リストを何秒ごとに引き直すか」を利用者に出すかがまだ決まっていないため、
   * 実装だけ用意して未配線のまま置いてある。出すと決めたら
   * `contentListWidgetSchema` に項目を足し、設定ドロワーから渡す。
   */
  refreshSec?: number;
}

export interface UseWidgetContentsResult {
  contents: Content[];
  isLoading: boolean;
  error: string | null;
}

// ============================================
// クエリ文字列 → API パラメータ
// ============================================

const splitStrings = (v: string | null): string[] => (v ? v.split(',').filter(Boolean) : []);
const splitIds = (v: string | null): number[] =>
  v ? v.split(',').map(Number).filter(Boolean) : [];
const toNumber = (v: string | null): number | null => (v ? Number(v) : null);

/**
 * 絞り込みクエリを FilterState へ戻す。
 * useFilterState の parseFilterFromParams と同じキー表だが、あちらは未 export のためここで組む
 * （キーの正は FILTER_PARAM_KEYS 由来の pickViewQuery が握るので、ホワイトリストは二重化しない）。
 * 未知キーは pickViewQuery が落とすため、ここには絞り込みと並び替えしか来ない。
 */
function parseWidgetFilter(p: URLSearchParams, today: YmdParts): FilterState {
  const purchase = resolveDatePresetParams(
    p.get('pdpreset'),
    p.get('pdfrom'),
    p.get('pdto'),
    today
  );
  const release = resolveDatePresetParams(p.get('rdpreset'), p.get('rdfrom'), p.get('rdto'), today);
  return {
    ...defaultFilterState,
    contentTypes: splitStrings(p.get('ct')),
    maturityRatings: splitStrings(p.get('mr')),
    platformTypes: splitStrings(p.get('pt')) as FilterState['platformTypes'],
    platformIds: splitIds(p.get('pid')),
    includeTags: splitIds(p.get('tag')),
    excludeTags: splitIds(p.get('notag')),
    tagMode: p.get('tagMode') === 'and' ? 'and' : 'or',
    progress: splitStrings(p.get('progress')) as FilterState['progress'],
    purchaseDateFrom: purchase.from,
    purchaseDateTo: purchase.to,
    purchaseDatePreset: purchase.preset,
    releaseDateFrom: release.from,
    releaseDateTo: release.to,
    releaseDatePreset: release.preset,
    scoreMin: toNumber(p.get('smin')),
    scoreMax: toNumber(p.get('smax')),
    scoreUnset: p.get('sunset') === '1',
    priceMin: toNumber(p.get('pmin')),
    priceMax: toNumber(p.get('pmax')),
    // 0・NaN は「絞り込みなし」に倒す（リスト id は 1 始まり）
    list: Number(p.get('list')) || null
  };
}

/**
 * `sort=accessedAt:desc,title:asc` を SortState へ戻す。
 * 軸の網羅表（useSortState の VALID_FIELDS）は持たない — 未知の軸はサーバの sortBuilder が
 * null に落として無視するため、ここで表を二重管理すると軸追加のたびに壊れる。
 */
function parseWidgetSort(p: URLSearchParams): SortState {
  const raw = p.get('sort');
  if (!raw) return [];
  return raw.split(',').flatMap((segment) => {
    const [field, order] = segment.split(':');
    if (!field || (order !== 'asc' && order !== 'desc')) return [];
    return [{ field: field as SortField, order }];
  });
}

function buildWidgetParams(query: string, limit: number): ContentsQueryParams {
  const p = new URLSearchParams(pickViewQuery(new URLSearchParams(query)));
  // 取得の都度（レンダー外）に今日を読む。相対の期間は日をまたいでも取得時点で直る
  const filters = parseWidgetFilter(p, todayParts(new Date()));
  return { page: 1, pageSize: limit, filters, sort: parseWidgetSort(p) };
}

/** pickViewQuery がキー順を正規化するので、書き順違いの同一条件は同じキーになる */
function buildWidgetCacheKey(query: string, limit: number): string {
  return `widget:${pickViewQuery(new URLSearchParams(query))}|${limit}`;
}

// ============================================
// in-flight dedup + TTL キャッシュ
// ============================================

const inflight = new Map<string, Promise<Content[]>>();

/**
 * 同一キーの取得を1本に束ねる。allowCache=false（自動更新）のときだけ TTL キャッシュを迂回する。
 */
function fetchWidgetContents(
  key: string,
  params: ContentsQueryParams,
  allowCache: boolean
): Promise<Content[]> {
  if (allowCache) {
    const cached = getCache(key);
    if (cached) return Promise.resolve(cached.items);
  }
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = api.getContents(params).then((res) => {
    setCache(key, { items: res.items, page: 1, totalPages: res.totalPages });
    return res.items;
  });
  inflight.set(key, promise);
  // 成否どちらでも in-flight は畳む。reject をここで受けることで unhandled rejection も防ぐ
  // （呼び出し側は元の promise に自分の catch を張るので、失敗はそちらへ届く）
  const drop = () => {
    if (inflight.get(key) === promise) inflight.delete(key);
  };
  promise.then(drop, drop);
  return promise;
}

/** テスト専用: in-flight とコンテンツキャッシュを破棄する */
export function resetWidgetContentsForTest(): void {
  inflight.clear();
  clearAllCache();
}

// ============================================
// フック
// ============================================

export function useWidgetContents({
  query,
  limit,
  enabled = true,
  refreshSec = 0
}: UseWidgetContentsOptions): UseWidgetContentsResult {
  const cacheKey = useMemo(() => buildWidgetCacheKey(query, limit), [query, limit]);

  // TTL 内の再マウントでスケルトンを1フレーム挟まないよう、初期値をキャッシュから起こす
  const [contents, setContents] = useState<Content[]>(() => getCache(cacheKey)?.items ?? []);
  const [isLoading, setIsLoading] = useState(() => enabled && getCache(cacheKey) === null);
  const [error, setError] = useState<string | null>(null);

  const load = useEffectEvent(async (allowCache: boolean, isCurrent: () => boolean) => {
    // 自動更新（allowCache=false）では isLoading を立てない — 更新のたびに中身が消えてちらつくため
    if (allowCache && getCache(cacheKey) === null) setIsLoading(true);
    try {
      const items = await fetchWidgetContents(
        cacheKey,
        buildWidgetParams(query, limit),
        allowCache
      );
      if (!isCurrent()) return;
      setContents(items);
      setError(null);
    } catch (err) {
      logger.error('dashboard', 'ウィジェットの作品取得に失敗しました', err, { cacheKey });
      if (isCurrent()) setError('作品の取得に失敗しました');
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const isCurrent = () => !cancelled;
    void load(true, isCurrent);
    return () => {
      cancelled = true;
    };
  }, [enabled, cacheKey]);

  useEffect(() => {
    if (!enabled || refreshSec <= 0) return;
    let cancelled = false;
    const isCurrent = () => !cancelled;
    let timer: ReturnType<typeof setInterval> | null = null;

    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };
    const start = () => {
      if (timer !== null) return;
      timer = setInterval(() => void load(false, isCurrent), refreshSec * 1000);
    };
    // 背面のタブで回し続けない（フォトフレーム端末を一晩中更新させないための必須要件）。
    // 復帰時は次の間隔を待たずに1回再検証してから再開する
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        stop();
        return;
      }
      void load(false, isCurrent);
      start();
    };

    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled, refreshSec, cacheKey]);

  return { contents, isLoading, error };
}

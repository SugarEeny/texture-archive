import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Content, FilterState, SortState } from '../types/ui';
import { api } from '../services/api';
import {
  getCache,
  setCache,
  clearCacheKey,
  isStale,
  markFresh,
  subscribeToCacheInvalidation
} from './useContentsCache';
import { logger } from '../utils/logger';
import { useDebouncedValue } from './useDebouncedValue';

/**
 * 条件が落ち着くまで取得を待つ時間。表示・絞り込みドロワーは操作を即座に URL へ反映するため、
 * タグを連続タップすると中間状態ぶんの取得が無駄に走る。それを1回にまとめる。
 */
const REQUEST_DEBOUNCE_MS = 250;

interface UseInfiniteContentsResult {
  products: Content[];
  isLoading: boolean;
  hasMore: boolean;
  /** 現在の条件に一致する総件数（読み込み済み件数ではない） */
  totalCount: number;
  loadMore: () => void;
  refetch: () => void;
  /** 表示中の検索条件を一意に表すキー（スクロール位置・アンカーの識別に使う） */
  cacheKey: string;
}

interface UseInfiniteContentsOptions {
  publisherId?: number;
  creatorId?: number;
  /** creatorId のロール絞り込み。creatorId 未指定時は無視される */
  creatorRole?: string;
  seriesId?: number;
  /** ゴミ箱一覧（削除済みのみ）を引く。フィルタ・ソート・検索は通常一覧と同じものが効く */
  trash?: boolean;
  filterState?: FilterState;
  sortState?: SortState;
}

interface ResolvedRequest extends UseInfiniteContentsOptions {
  searchQuery: string;
  pageSize: number;
}

export function useInfiniteContents(
  pageSize = 20,
  searchQuery = '',
  options: UseInfiniteContentsOptions = {}
): UseInfiniteContentsResult {
  const { publisherId, creatorId, creatorRole, seriesId, trash, filterState, sortState } = options;

  const requestKey = useMemo(
    () =>
      JSON.stringify({
        searchQuery,
        pageSize,
        publisherId,
        creatorId,
        creatorRole,
        seriesId,
        trash,
        filterState,
        sortState
      }),
    [
      searchQuery,
      pageSize,
      publisherId,
      creatorId,
      creatorRole,
      seriesId,
      trash,
      filterState,
      sortState
    ]
  );

  // fetchKey は「落ち着いた条件」。取得パラメータも同じスナップショット（request）から作るため、
  // キャッシュキーと実際に投げた条件が食い違うことがない。
  // 初回は useDebouncedValue が即座に返すのでマウント時のフェッチは遅れない。
  // 遅らせるのは「取得」だけで、「表示のリセット」は下記のとおり requestKey（デバウンス前）に紐付ける。
  const fetchKey = useDebouncedValue(requestKey, REQUEST_DEBOUNCE_MS);
  const request = useMemo(() => JSON.parse(fetchKey) as ResolvedRequest, [fetchKey]);

  const initCached = getCache(requestKey);
  const [products, setProducts] = useState<Content[]>(initCached?.items ?? []);
  const [page, setPage] = useState(initCached?.page ?? 1);
  const [totalPages, setTotalPages] = useState(initCached?.totalPages ?? 1);
  const [totalCount, setTotalCount] = useState(initCached?.totalCount ?? 0);
  const [isLoading, setIsLoading] = useState(!initCached);
  const isLoadingRef = useRef(!initCached);
  // いま表示すべき条件。解決が遅れた旧リクエストが表示を奪わないための照合キー
  const activeKeyRef = useRef(requestKey);

  // === レンダー中の setState: 条件変化を同期的に検知（ブラウザペイント前にリセット）===
  // デバウンス後の fetchKey ではなく requestKey を見るのは、操作した瞬間から
  // ローディング表示（スケルトン）に切り替えるため。250ms のデバウンス中に前の条件の
  // 内容が残り続けるのを防ぐ。新条件がキャッシュ済みならデバウンスを待たず即座に差し替わる。
  const [prevRequestKey, setPrevRequestKey] = useState(requestKey);
  if (prevRequestKey !== requestKey) {
    setPrevRequestKey(requestKey);
    const newCached = getCache(requestKey);
    setProducts(newCached?.items ?? []);
    setPage(newCached?.page ?? 1);
    setTotalPages(newCached?.totalPages ?? 1);
    setTotalCount(newCached?.totalCount ?? 0);
    setIsLoading(!newCached);
    isLoadingRef.current = !newCached;
    activeKeyRef.current = requestKey;
  }

  const fetchPage = useCallback(
    async (pageNum: number, append: boolean, query: string) => {
      const key = fetchKey;
      setIsLoading(true);
      isLoadingRef.current = true;
      try {
        const params: Parameters<typeof api.getContents>[0] = {
          page: pageNum,
          pageSize: request.pageSize
        };
        if (query) params.searchQuery = query;
        if (request.publisherId) params.publisherId = request.publisherId;
        if (request.creatorId) params.creatorId = request.creatorId;
        if (request.creatorRole) params.creatorRole = request.creatorRole;
        if (request.seriesId) params.seriesId = request.seriesId;
        if (request.trash) params.trash = true;
        if (request.filterState) params.filters = request.filterState;
        if (request.sortState) params.sort = request.sortState;
        const result = await api.getContents(params);
        if (!Array.isArray(result?.items)) {
          logger.warn('useInfiniteContents', 'getContents returned unexpected response', {
            result
          });
          return;
        }
        // 取得中に条件が変わっていたら表示は差し替えない（ローディング表示が旧条件のデータで
        // 一瞬解除されるのを防ぐ）。取れた内容は自分が投げた条件のキーへ入れておき、
        // その条件へ戻ってきたときのキャッシュヒットに使う
        if (activeKeyRef.current !== key) {
          if (!append) {
            setCache(key, {
              items: result.items,
              page: result.page,
              totalPages: result.totalPages,
              totalCount: result.totalCount
            });
          }
          return;
        }
        setProducts((prev) => {
          const next = append ? [...prev, ...result.items] : result.items;
          setCache(key, {
            items: next,
            page: result.page,
            totalPages: result.totalPages,
            totalCount: result.totalCount
          });
          return next;
        });
        setPage(result.page ?? 1);
        setTotalPages(result.totalPages ?? 1);
        setTotalCount(result.totalCount ?? 0);
      } catch (error) {
        logger.error('useInfiniteContents', 'Failed to fetch contents', error);
      } finally {
        // 旧リクエストの完了で今のローディング表示を解除しない（解除は現条件の取得完了時だけ）
        if (activeKeyRef.current === key) {
          setIsLoading(false);
          isLoadingRef.current = false;
        }
      }
    },
    [request, fetchKey]
  );

  // stale-while-revalidate: invalidateCache() はキャッシュを削除せず stale マークするだけ
  // （ContentList.tsx のスクロール復元が list.length>0 前提のため）。読み込み済みページぶんを
  // 1リクエストで取り直し、件数・高さをおおむね保ったまま内容だけ最新化する。
  const revalidatingRef = useRef(false);
  // 実行中に届いた invalidate を取りこぼさないためのフラグ。実行中の再入は
  // このフラグを立てて早期 return し、フェッチ完了後にもう一度ループを回して
  // 最新化する（閉じる直前フラッシュ PUT の反映がマウント時 revalidate の実行中に
  // 潰されるのを防ぐ）。
  const pendingRevalidateRef = useRef(false);
  const revalidateWindow = useCallback(async () => {
    if (revalidatingRef.current) {
      pendingRevalidateRef.current = true;
      return;
    }
    if (!getCache(fetchKey)) return;
    revalidatingRef.current = true;
    try {
      do {
        pendingRevalidateRef.current = false;
        const cached = getCache(fetchKey);
        if (!cached) break;
        // 窓幅は読み込み済み件数そのものではなくページ境界へ切り上げる。件数ちょうどで
        // 取り直すと、増えた1件が構造的に窓の外へ落ちて「件数だけ増えて出てこない」状態に
        // なる（マイリストに入れた作品が末尾に並ぶ場合が該当）。0件でも1ページ分は引くので、
        // 空のまま開いたゴミ箱に1件目が入った場合もこの1本で拾える。
        const loadedPages = Math.max(1, Math.ceil(cached.items.length / request.pageSize));
        const windowSize = loadedPages * request.pageSize;
        const params: Parameters<typeof api.getContents>[0] = { page: 1, pageSize: windowSize };
        if (request.searchQuery) params.searchQuery = request.searchQuery;
        if (request.publisherId) params.publisherId = request.publisherId;
        if (request.creatorId) params.creatorId = request.creatorId;
        if (request.creatorRole) params.creatorRole = request.creatorRole;
        if (request.seriesId) params.seriesId = request.seriesId;
        if (request.trash) params.trash = true;
        if (request.filterState) params.filters = request.filterState;
        if (request.sortState) params.sort = request.sortState;
        const result = await api.getContents(params);
        if (!Array.isArray(result?.items)) {
          logger.warn('useInfiniteContents', 'revalidateWindow returned unexpected response', {
            result
          });
          return;
        }
        setProducts(result.items);
        const nextTotalCount = result.totalCount ?? cached.totalCount ?? 0;
        // ページング状態は「元の pageSize 換算」で入れ直す。据え置くと、窓に収まらない
        // 位置に増えた作品へ hasMore が false のまま辿り着けなくなる
        const nextTotalPages = Math.max(1, Math.ceil(nextTotalCount / request.pageSize));
        const nextPage = Math.min(loadedPages, nextTotalPages);
        setTotalCount(nextTotalCount);
        setPage(nextPage);
        setTotalPages(nextTotalPages);
        setCache(fetchKey, {
          items: result.items,
          page: nextPage,
          totalPages: nextTotalPages,
          totalCount: nextTotalCount
        });
        // 実行中に新たな invalidate が届いていれば pendingRevalidateRef が立ち、再ループする
      } while (pendingRevalidateRef.current);
      markFresh(fetchKey);
    } catch (error) {
      logger.error('useInfiniteContents', 'Failed to revalidate contents', error);
      // 失敗時は stale のまま残し、次回マウント時などに再試行させる
    } finally {
      revalidatingRef.current = false;
    }
  }, [fetchKey, request]);

  useEffect(() => {
    if (getCache(fetchKey)) return;
    fetchPage(1, false, request.searchQuery);
  }, [fetchPage, request, fetchKey]);

  // マウント時点で stale なキャッシュ（滞在中の進捗保存等で invalidate 済み）は
  // 同期シードした表示を保ちつつ背景で再取得する
  useEffect(() => {
    if (isStale(fetchKey)) revalidateWindow();
  }, [fetchKey, revalidateWindow]);

  const loadMore = useCallback(() => {
    if (isLoadingRef.current || page >= totalPages) return;
    fetchPage(page + 1, true, request.searchQuery);
  }, [fetchPage, page, totalPages, request]);

  const refetch = useCallback(() => {
    clearCacheKey(fetchKey);
    fetchPage(1, false, request.searchQuery);
  }, [fetchPage, request, fetchKey]);

  useEffect(() => {
    return subscribeToCacheInvalidation(() => {
      revalidateWindow();
    });
  }, [revalidateWindow]);

  return {
    products,
    isLoading,
    hasMore: page < totalPages,
    totalCount,
    loadMore,
    refetch,
    // 表示中（＝これから表示する）条件の識別子。デバウンス前の requestKey を返すことで、
    // 条件を変えた瞬間に ContentList の storageKey / アンカーも切り替わる
    // （旧条件のスクロール位置が空リストの rangeChanged(0) で潰されない）
    cacheKey: requestKey
  };
}

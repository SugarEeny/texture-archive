import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { api } from '../../services/api';
import type {
  CollectedCounts,
  CollectedItem,
  CollectedListParams,
  CollectedSort
} from '../../services/api/inboxApi';
import { subtractCollectedCounts } from '../../utils/collected/collectedDeletion';
import { mergeCollectedPages } from '../../utils/collected/mergeCollectedPages';
import { logger } from '../../utils/logger';
import { useServerEvent } from '../useServerEvents';

const MOD = 'inbox/collectedList';
/** サーバ上限（`COLLECTED_LIST_LIMITS.maxPageSize`）。無限読み込みなので毎回上限まで読む */
export const COLLECTED_PAGE_SIZE = 100;
/** 「受信中（active）」の行がある間の再取得間隔（Phase C の U-A） */
export const ACTIVE_ROW_REFRESH_MS = 10_000;

export type CollectedStatus = 'all' | 'unlinked' | 'linked' | 'broken';

export interface CollectedListFilters {
  /** Platform の名前。'' はすべて */
  platform: string;
  /** 状態 4 択。'unlinked' = linked:false / 'linked' = linked:true / 'broken' = broken:true / 'all' は何も付けない */
  status: CollectedStatus;
  /** 題名 or externalId の部分一致。'' は指定なし */
  q: string;
  sort: CollectedSort;
}

/** 既定は 'unlinked'（普段はキューとして使うため）。sort も既定の collected_desc */
export const EMPTY_COLLECTED_FILTERS: CollectedListFilters = {
  platform: '',
  status: 'unlinked',
  q: '',
  sort: 'collected_desc'
};

const EMPTY_COUNTS: CollectedCounts = { all: 0, unlinked: 0, linked: 0, broken: 0 };

function toQuery(filters: CollectedListFilters, page: number): CollectedListParams {
  return {
    ...(filters.platform ? { platform: filters.platform } : {}),
    ...(filters.status === 'unlinked' ? { linked: false } : {}),
    ...(filters.status === 'linked' ? { linked: true } : {}),
    ...(filters.status === 'broken' ? { broken: true } : {}),
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.sort !== 'collected_desc' ? { sort: filters.sort } : {}),
    page,
    pageSize: COLLECTED_PAGE_SIZE
  };
}

/** 1回分の応答の積み上げ。key が一致する間だけ「今の絞り込みの結果」として使える */
interface Loaded {
  key: string;
  items: CollectedItem[];
  loadedPage: number;
  total: number;
  counts: CollectedCounts;
  /** その場の取り直し（reloadInPlace）のたびに進む。古い世代で始まった loadMore を捨てる鍵 */
  rev: number;
}

/**
 * 採録一覧（サーバ側ページング + フロント側で継ぎ足す無限読み込み）。
 *
 * 絞り込み（platform / status / q / sort）を変えたら 1 ページ目からやり直す。読み込み中は
 * 「要求した鍵の結果がまだ無い」から導き、effect で setState しない（既存の流儀を継ぐ）
 */
export function useCollectedList() {
  const [filters, setFiltersState] = useState<CollectedListFilters>(EMPTY_COLLECTED_FILTERS);
  const [tick, setTick] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);

  const key = useMemo(() => `${JSON.stringify(filters)}#${tick}`, [filters, tick]);

  useEffect(() => {
    let cancelled = false;
    api
      .getCollectedList(toQuery(filters, 1))
      .then((res) => {
        if (cancelled) return;
        setLoaded({
          key,
          items: res.items,
          loadedPage: 1,
          total: res.total,
          counts: res.counts,
          rev: 0
        });
        setFailure(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error(MOD, '採録一覧の取得に失敗', err, { query: toQuery(filters, 1) });
        setFailure({
          key,
          message:
            err instanceof Error && err.message ? err.message : '採録一覧の取得に失敗しました'
        });
      });
    return () => {
      cancelled = true;
    };
  }, [key, filters]);

  const isCurrent = loaded?.key === key;
  const items = isCurrent ? loaded.items : [];
  const total = isCurrent ? loaded.total : 0;
  const counts = isCurrent ? loaded.counts : EMPTY_COUNTS;
  const hasMore = isCurrent && items.length < total;

  const loadMore = useCallback(() => {
    if (!isCurrent || !hasMore || isLoadingMore) return;
    const requestKey = key;
    const requestRev = loaded.rev;
    const nextPage = loaded.loadedPage + 1;
    setIsLoadingMore(true);
    api
      .getCollectedList(toQuery(filters, nextPage))
      .then((res) => {
        setLoaded((prev) => {
          if (!prev || prev.key !== requestKey || prev.rev !== requestRev) return prev;
          return {
            ...prev,
            items: mergeCollectedPages([prev.items, res.items]),
            loadedPage: nextPage,
            total: res.total,
            counts: res.counts
          };
        });
      })
      .catch((err: unknown) => {
        logger.error(MOD, '採録一覧の追加読み込みに失敗', err, {
          query: toQuery(filters, nextPage)
        });
      })
      .finally(() => setIsLoadingMore(false));
  }, [isCurrent, hasMore, isLoadingMore, key, loaded, filters]);

  const setFilters = useCallback((next: CollectedListFilters) => setFiltersState(next), []);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  /**
   * 鍵（tick）を変えずに、読み込み済みの全ページを取り直して差し替える。refresh() と違い items を空にせず
   * isLoading も立てないので、選択行・右パネル・SP の ?id 詳細が崩れない。失敗は reject（前の items を保つ）
   */
  const reloadInPlace = useCallback(async (): Promise<void> => {
    if (!isCurrent) return;
    const requestKey = key;
    const pages = Array.from({ length: loaded.loadedPage }, (_, i) => i + 1);
    const responses = await Promise.all(
      pages.map((p) => api.getCollectedList(toQuery(filters, p)))
    );
    const last = responses[responses.length - 1];
    setLoaded((prev) => {
      if (!prev || prev.key !== requestKey) return prev;
      return {
        ...prev,
        items: mergeCollectedPages(responses.map((r) => r.items)),
        total: last.total,
        counts: last.counts,
        rev: prev.rev + 1
      };
    });
  }, [isCurrent, key, loaded, filters]);

  /** 今の絞り込みに入る採録の件数をサーバーへ問い合わせる（帯の「新しく N 件」用。一覧は変えない） */
  const probeTotal = useCallback((): Promise<number> => {
    const { page: _page, pageSize: _pageSize, ...query } = toQuery(filters, 1);
    return api.getCollectedTotal(query);
  }, [filters]);

  /** 右パネルで1件だけ最新化した後の差し替え（全件は取り直さない） */
  const replaceItem = useCallback((item: CollectedItem) => {
    setLoaded((prev) => {
      if (!prev) return prev;
      const idx = prev.items.findIndex((it) => it.id === item.id);
      if (idx === -1) return prev;
      const items = [...prev.items];
      items[idx] = item;
      return { ...prev, items };
    });
  }, []);

  /** 削除した行を一覧から外す（全件は取り直さない）。`replaceItem` の隣に置く */
  const removeItems = useCallback((removed: CollectedItem[]) => {
    if (removed.length === 0) return;
    setLoaded((prev) => {
      if (!prev) return prev;
      const removedIds = new Set(removed.map((it) => it.id));
      const stillPresent = prev.items.filter((it) => removedIds.has(it.id));
      if (stillPresent.length === 0) return prev;
      return {
        ...prev,
        items: prev.items.filter((it) => !removedIds.has(it.id)),
        total: Math.max(0, prev.total - stillPresent.length),
        counts: subtractCollectedCounts(prev.counts, stillPresent)
      };
    });
  }, []);

  // 受信途中（受信中・受信待ち。放置は除く）の行が1つでもある間だけ 10 秒おきに個別再取得する。
  // 受信待ちも含めるのは、送信が始まったら行をスピナーへ変えるため（ユーザー要望）。一覧全体は
  // 取り直さず（表示中のスクロール位置・選択を崩さないよう）行ごとに `replaceItem` で差し替える。
  // 間隔・visibilitychange ガードは `useWidgetContents.ts` と同じ形（背面タブでは回さない・
  // 復帰時に1回即時実行してから再開する）
  // どれかの種類の群に受信途中（放置でない）があれば対象。`fileSets` は代表の 1 群しか見ない
  const isReceivingRow = (it: CollectedItem) =>
    it.fileSetGroups.some((g) => g.pending !== null && !g.pending.stale);
  const hasActiveRow = items.some(isReceivingRow);

  const refreshActiveRows = () => {
    const targets = items.filter(isReceivingRow).map((it) => it.id);
    if (targets.length === 0) return;
    void Promise.all(
      targets.map((id) =>
        api.getCollected(id).catch((err: unknown) => {
          logger.warn(MOD, '受信中の行の再取得に失敗', { id, err });
          return null;
        })
      )
    ).then((results) => {
      for (const refreshed of results) {
        if (refreshed !== null) replaceItem(refreshed);
      }
    });
  };
  // タイマー / visibilitychange 用（effect からは最新の items を読む EffectEvent 経由で呼ぶ）
  const refreshOnTick = useEffectEvent(() => refreshActiveRows());
  // 束が揃った合図で即取り直す（10 秒ポーリングは保険）。受信途中の行が無い間は購読しない
  useServerEvent('inbox', () => refreshActiveRows(), hasActiveRow);

  useEffect(() => {
    if (!hasActiveRow) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };
    const start = () => {
      if (timer !== null) return;
      timer = setInterval(refreshOnTick, ACTIVE_ROW_REFRESH_MS);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        stop();
        return;
      }
      refreshOnTick();
      start();
    };

    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [hasActiveRow]);

  return {
    items,
    total,
    counts,
    hasMore,
    isLoadingMore,
    loadMore,
    filters,
    setFilters,
    isLoading: loaded?.key !== key && failure?.key !== key,
    error: failure?.key === key ? failure.message : null,
    refresh,
    reloadInPlace,
    probeTotal,
    replaceItem,
    removeItems
  };
}

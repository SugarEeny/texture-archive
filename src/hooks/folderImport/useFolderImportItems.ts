import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api';
import type {
  FolderImportCountsDto,
  FolderImportFilterKind,
  FolderImportItemDto,
  FolderImportListDto,
  FolderImportSort
} from '../../types/folderImport';
import { logger } from '../../utils/logger';

const MOD = 'folderImport/items';
export const FOLDER_IMPORT_PAGE_SIZE = 100;

export interface FolderImportFilters {
  kind: FolderImportFilterKind;
  q: string;
  /** 1 つの走査に絞る。null はすべて */
  scanId: number | null;
  sort: FolderImportSort;
}

interface Loaded {
  key: string;
  items: FolderImportItemDto[];
  pages: number;
  total: number;
  counts: FolderImportCountsDto;
  /** 取り直しのたびに進む。古い世代で始まった続きの読み込みを捨てる */
  revision: number;
}

const countsOf = ({
  byKind,
  selected,
  undecided,
  proposals
}: FolderImportListDto): FolderImportCountsDto => ({ byKind, selected, undecided, proposals });

/** ページの境目がずれて同じ行が 2 回届いても、1 行にする */
function mergePages(pages: readonly FolderImportItemDto[][]): FolderImportItemDto[] {
  return [...new Map(pages.flat().map((item) => [item.id, item])).values()];
}

/**
 * 責務: 照合の一覧を 100 件ずつ継ぎ足して読み、決定の後も位置を保ったまま直す
 * 利用元: InboxFoldersPage（照合の確認）
 * 依存: folderImportApi
 * 注意: 絞り込みや並び順を変えると 1 ページ目からやり直す。件数（counts）は絞り込みの間も前の値を出し続ける。
 *       1 件の決定は replaceItem + refreshCounts、まとめての変更は reload（読み込み済みの全ページ）を使う。
 */
export function useFolderImportItems(filters: FolderImportFilters) {
  const { kind, q, scanId, sort } = filters;
  const key = JSON.stringify([kind, q, scanId, sort]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const fetchPage = useCallback(
    (page: number, pageSize?: number) =>
      api.getFolderImportItems({ kind, q, scanId: scanId ?? undefined, sort, page, pageSize }),
    [kind, q, scanId, sort]
  );

  useEffect(() => {
    let isStale = false;
    fetchPage(1)
      .then((res) => {
        if (isStale) return;
        const { items, total } = res;
        setLoaded({ key, items, pages: 1, total, counts: countsOf(res), revision: 0 });
        setFailure(null);
      })
      .catch((err: unknown) => {
        if (isStale) return;
        logger.warn(MOD, 'Failed to load items', { key, err });
        setFailure({
          key,
          message: err instanceof Error ? err.message : '一覧の取得に失敗しました'
        });
      });
    return () => {
      isStale = true;
    };
  }, [key, fetchPage]);

  const isCurrent = loaded !== null && loaded.key === key;
  const items = useMemo(() => (isCurrent ? loaded.items : []), [isCurrent, loaded]);
  const total = isCurrent ? loaded.total : 0;
  const pages = isCurrent ? loaded.pages : 0;
  const revision = isCurrent ? loaded.revision : 0;
  const hasMore = isCurrent && pages * FOLDER_IMPORT_PAGE_SIZE < total;

  const loadMore = useCallback(() => {
    if (!hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    fetchPage(pages + 1)
      .then((res) => {
        setLoaded((prev) =>
          prev === null || prev.key !== key || prev.revision !== revision
            ? prev
            : {
                ...prev,
                items: mergePages([prev.items, res.items]),
                pages: pages + 1,
                total: res.total,
                counts: countsOf(res)
              }
        );
      })
      .catch((err: unknown) => logger.warn(MOD, 'Failed to load more items', { key, err }))
      .finally(() => setIsLoadingMore(false));
  }, [hasMore, isLoadingMore, fetchPage, pages, key, revision]);

  /** 読み込み済みの全ページを取り直す。行は消さずに差し替えるので、位置が保たれる。失敗は投げる */
  const reload = useCallback(async () => {
    const results = await Promise.all(
      Array.from({ length: Math.max(pages, 1) }, (_, i) => fetchPage(i + 1))
    );
    const last = results[results.length - 1];
    setFailure(null);
    setLoaded((prev) => {
      if (prev !== null && prev.key !== key) return prev;
      return {
        key,
        items: mergePages(results.map((res) => res.items)),
        pages: results.length,
        total: last.total,
        counts: countsOf(last),
        revision: (prev?.revision ?? 0) + 1
      };
    });
  }, [pages, fetchPage, key]);

  /** 行はそのままで、件数だけを取り直す（1 件ずつ続けて決めるとき） */
  const refreshCounts = useCallback(async () => {
    const res = await fetchPage(1, 1);
    setLoaded((prev) => (prev?.key === key ? { ...prev, counts: countsOf(res) } : prev));
  }, [fetchPage, key]);

  /** 本体を入れ替えると行の id が変わるので、そのときは前の id を渡す */
  const replaceItem = useCallback((item: FolderImportItemDto, replacedId = item.id) => {
    setLoaded((prev) =>
      prev === null
        ? prev
        : { ...prev, items: prev.items.map((it) => (it.id === replacedId ? item : it)) }
    );
  }, []);

  const error = failure !== null && failure.key === key ? failure.message : null;
  return {
    items,
    total,
    /** まだ 1 度も読めていなければ null */
    counts: loaded?.counts ?? null,
    hasMore,
    isLoading: !isCurrent && error === null,
    isLoadingMore,
    error,
    loadMore,
    reload,
    refreshCounts,
    replaceItem
  };
}

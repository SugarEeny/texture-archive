import { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import type {
  CreatorOverviewItem,
  PublisherOverviewItem,
  SeriesOverviewItem
} from '../services/api';

interface UsePeopleOverviewReturn<T> {
  people: T[];
  isLoading: boolean;
  refresh: () => Promise<void>;
}

function usePeopleFetch<T>(fetchFn: () => Promise<T[]>): UsePeopleOverviewReturn<T> {
  const [people, setPeople] = useState<T[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchPeople = useCallback(async () => {
    setIsLoading(true);
    try {
      setPeople(await fetchFn());
    } finally {
      setIsLoading(false);
    }
    // fetchFn は呼び出し側で毎回新しい関数参照になり得るため依存に含めない
    // （kind は呼び出し中に変わらない前提。ページはマウントごとに固定の kind で呼ぶ）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchPeople();
  }, [fetchPeople]);

  return { people, isLoading, refresh: fetchPeople };
}

type OverviewItem = CreatorOverviewItem | PublisherOverviewItem | SeriesOverviewItem;

const OVERVIEW_FETCHERS = {
  creator: () => api.getCreatorOverview(),
  publisher: () => api.getPublisherOverview(),
  series: () => api.getSeriesOverview()
};

export function usePeopleOverview(kind: 'creator'): UsePeopleOverviewReturn<CreatorOverviewItem>;
export function usePeopleOverview(
  kind: 'publisher'
): UsePeopleOverviewReturn<PublisherOverviewItem>;
export function usePeopleOverview(kind: 'series'): UsePeopleOverviewReturn<SeriesOverviewItem>;
export function usePeopleOverview(
  kind: 'creator' | 'publisher' | 'series'
): UsePeopleOverviewReturn<OverviewItem> {
  // オーバーロードで戻り値の型は呼び出し側ごとに絞られるため、ここでは union のまま返してよい。
  // 型引数は明示する（fetcher の union から推論させると、構造の近い片方の型に寄せられて落ちる）
  return usePeopleFetch<OverviewItem>(OVERVIEW_FETCHERS[kind]);
}

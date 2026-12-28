import { useState, useEffect } from 'react';
import { useEffectEvent } from 'react';
import { api } from '../services/api';
import type { CreatorProfile, PublisherProfile, SeriesProfile } from '../services/api';

interface UsePeopleProfileReturn<T> {
  profile: T | null;
  isLoading: boolean;
  /** 404 等の取得失敗（存在しない ID）。呼び出し側は「見つかりません」を表示する */
  notFound: boolean;
}

function usePeopleProfileFetch<T>(
  fetchFn: (id: number) => Promise<T>,
  id: number
): UsePeopleProfileReturn<T> {
  const [profile, setProfile] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const load = useEffectEvent(async (targetId: number) => {
    setIsLoading(true);
    setNotFound(false);
    try {
      setProfile(await fetchFn(targetId));
    } catch {
      setProfile(null);
      setNotFound(true);
    } finally {
      setIsLoading(false);
    }
  });

  useEffect(() => {
    load(id);
  }, [id]);

  return { profile, isLoading, notFound };
}

const PROFILE_FETCHERS = {
  creator: (id: number) => api.getCreatorProfile(id),
  publisher: (id: number) => api.getPublisherProfile(id),
  series: (id: number) => api.getSeriesProfile(id)
};

export function usePeopleProfile(
  kind: 'creator',
  id: number
): UsePeopleProfileReturn<CreatorProfile>;
export function usePeopleProfile(
  kind: 'publisher',
  id: number
): UsePeopleProfileReturn<PublisherProfile>;
export function usePeopleProfile(kind: 'series', id: number): UsePeopleProfileReturn<SeriesProfile>;
export function usePeopleProfile(
  kind: 'creator' | 'publisher' | 'series',
  id: number
): UsePeopleProfileReturn<CreatorProfile | PublisherProfile | SeriesProfile> {
  // 型引数は明示する（fetcher の union から推論させると、構造の近い片方の型に寄せられて落ちる）
  return usePeopleProfileFetch<CreatorProfile | PublisherProfile | SeriesProfile>(
    PROFILE_FETCHERS[kind],
    id
  );
}

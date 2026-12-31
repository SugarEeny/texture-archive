import { useEffect, useState } from 'react';
import { api } from '../../../services/api';
import type { TagInboxItem } from '../../../services/api/inboxTagsApi';
import { useKeyedFetch } from '../payments/useKeyedFetch';

const NO_ITEMS: TagInboxItem[] = [];
const FETCH = () => api.getInboxTags();

/** 採録に出てくる未登録のタグの一覧（「出さない」も含む）。`usePublisherInbox` と同じ作り */
export function useTagInbox() {
  const { data, isLoading, error, reload, refresh } = useKeyedFetch(
    'tag-inbox',
    FETCH,
    '未登録のタグの取得に失敗しました'
  );
  return { items: data?.items ?? NO_ITEMS, isLoading, error, reload, refresh };
}

/** 続けて選ぶ・↑↓ で続けて移る間は数えない（1 回ごとにサーバーが全採録を読むため） */
const USAGE_DELAY_MS = 200;

/** 選んだタグを付ける作品の数と、採録の例。選び直したら、数え終わるまで data は null */
export function useTagUsage(names: readonly string[]) {
  const wanted = names.length === 0 ? null : JSON.stringify(names);
  // useDebouncedValue は初回を待たない。右パネルはタグごとに作り直されるので、初回も待つ必要がある
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setKey(wanted), USAGE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [wanted]);
  const { data, error } = useKeyedFetch(
    key,
    () => api.getInboxTagUsage(JSON.parse(key ?? '[]')),
    '作品の数の取得に失敗しました'
  );
  return key === wanted ? { data, error } : { data: null, error: null };
}

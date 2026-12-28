import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import type { TagOverviewItem } from '../services/api';

/**
 * 閲覧用タグ一覧（/tags）の取得。作品のあるタグだけがサーバーから返る。
 * `usePeopleOverview` は kind とお気に入りを前提にした作りなので、別の小さなフックにしている。
 */
export function useTagOverview() {
  const [tags, setTags] = useState<TagOverviewItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      setTags(await api.getTagOverview());
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { tags, isLoading, refresh };
}

import { useCallback, useMemo, useState } from 'react';
import { api } from '../../../services/api';
import type { PublisherWithUsage } from '../../../services/api/types';
import { useKeyedFetch } from '../payments/useKeyedFetch';

const NO_OPTIONS: PublisherWithUsage[] = [];
const FETCH = () => api.getPublishers();

/**
 * 対応先の選択肢（Publisher の一覧。iconPath / nameReading / 別名を含む）。マウントで 1 回だけ取る。
 * 取得に失敗したら `loaded=false` + `error` で区別できる（空配列で「選択肢が無い」と嘘をつかない）。
 * `add` は名前で作ったものを足す（同じ id は重ねない）。
 */
export function usePublisherOptions() {
  const { data, error } = useKeyedFetch(
    'publisher-options',
    FETCH,
    'パブリッシャー一覧の取得に失敗しました'
  );
  const [added, setAdded] = useState<PublisherWithUsage[]>([]);

  const add = useCallback((p: PublisherWithUsage) => {
    setAdded((prev) => (prev.some((x) => x.id === p.id) ? prev : [...prev, p]));
  }, []);

  const options = useMemo(() => {
    if (data === null) return NO_OPTIONS;
    const ids = new Set(data.map((p) => p.id));
    return [...data, ...added.filter((p) => !ids.has(p.id))];
  }, [data, added]);

  return { options, loaded: data !== null, error, add };
}

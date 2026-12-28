import { api } from '../../../services/api';
import type { PublisherInboxItem } from '../../../services/api/inboxPublishersApi';
import { useKeyedFetch } from '../payments/useKeyedFetch';

const NO_ITEMS: PublisherInboxItem[] = [];
const FETCH = () => api.getInboxPublishers();

/**
 * パブリッシャーの取り込み（`/inbox/publishers`）の一覧。未確定・確定済みの両方を返す応答で、
 * 絞り込みや集計は一覧を絞らず画面で計算する（`utils/publishers/publisherInboxView.ts`）。
 * マウントで 1 回取り、`reload()` で取り直す（取り直しの間は前の一覧を保つ）。
 * `refresh()` は結果まで待てる取り直しで、失敗で reject する。
 */
export function usePublisherInbox() {
  const { data, isLoading, error, reload, refresh } = useKeyedFetch(
    'publisher-inbox',
    FETCH,
    'パブリッシャーの取得に失敗しました'
  );
  return { items: data?.items ?? NO_ITEMS, isLoading, error, reload, refresh };
}

import { api } from '../../../services/api';
import type { CreatorInboxItem } from '../../../services/api/inboxCreatorsApi';
import { useKeyedFetch } from '../payments/useKeyedFetch';

const NO_ITEMS: CreatorInboxItem[] = [];
const FETCH = () => api.getInboxCreators();

/**
 * クリエイターの取り込み（`/inbox/creators`）の左ペイン。決済・プラン・プロフィールを束ねた一覧で、
 * 右ペインの各タブの元も同じ応答に入っている。マウントで 1 回取り、`reload()` で取り直す
 * （取り直しの間は前の一覧を保つ）。`refresh()` は結果まで待てる取り直しで、失敗で reject する
 * （`InboxStaleBanner` の「更新」が使う）。絞り込みや集計は一覧を絞らず画面で計算する
 * （`utils/creators/creatorInboxFilter.ts`）。
 */
export function useCreatorInbox() {
  const { data, isLoading, error, reload, refresh } = useKeyedFetch(
    'creator-inbox',
    FETCH,
    'クリエイターの取得に失敗しました'
  );
  return { items: data?.items ?? NO_ITEMS, isLoading, error, reload, refresh };
}

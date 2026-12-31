import { useState } from 'react';
import { api } from '../../../services/api';
import type {
  SameCreatorGroupDto,
  SeparatePairDto
} from '../../../services/api/inboxSameCreatorsApi';
import { logger } from '../../../utils/logger';
import { useKeyedFetch } from '../payments/useKeyedFetch';

const NO_GROUPS: SameCreatorGroupDto[] = [];
const NO_PAIRS: SeparatePairDto[] = [];
const FETCH = () => api.getSameCreators();

/**
 * 同じ人かもしれないクリエイターの組と、「別の人」と決める操作。
 * 一覧の補助なので、取得に失敗しても画面には出さない（ログだけ）。操作の失敗は `error` に入る
 */
export function useSameCreators() {
  const { data, reload, refresh } = useKeyedFetch(
    'same-creators',
    FETCH,
    '同じ人かもしれない組の取得に失敗しました'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setSeparate = async (creatorIds: number[], separate: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api.separateCreators({ creatorIds, separate });
      // 取り直すまで押せないままにする（消える前のカードをもう一度押させない）
      await refresh();
    } catch (err) {
      logger.error('inbox/sameCreators', 'Failed to change separate creators', err, { separate });
      setError(err instanceof Error ? err.message : '「別の人」の変更に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  return {
    groups: data?.groups ?? NO_GROUPS,
    separated: data?.separated ?? NO_PAIRS,
    busy,
    error,
    setSeparate,
    reload,
    refresh
  };
}

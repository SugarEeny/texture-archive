import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import type { EntitySuggestionItem, EntitySuggestions } from '../services/api';
import {
  EntitySuggestionsContext,
  EntitySuggestionsContextValue
} from './EntitySuggestionsContext';
import { logger } from '../utils/logger';

type EntitySuggestionsState = Omit<EntitySuggestionsContextValue, 'refresh'>;

const defaultState: EntitySuggestionsState = {
  creators: [],
  publishers: [],
  series: [],
  isLoaded: false,
  seriesLoaded: false
};

/**
 * 人物（作者 / 出版社）の候補ランキングを取る。
 * 縮退を関数内に閉じ込めてあるので、失敗してもシリーズ側の結果を巻き込まない。
 */
async function fetchPeopleSuggestions(): Promise<EntitySuggestions> {
  try {
    return await api.getPeopleSuggestions();
  } catch (err) {
    logger.warn('EntitySuggestionsProvider', '人物の候補ランキングの取得に失敗しました', { err });
    return { creators: [], publishers: [] };
  }
}

/**
 * シリーズの候補ランキングを取る。失敗時の縮退は人物側と対称に空配列だが、
 * **成功可否も一緒に返す**。空配列だけでは「1件も無い」と「取れなかった」を区別できず、
 * 「この名前は新規か」の判定が全件新規に化けるため。
 */
async function fetchSeriesSuggestions(): Promise<{
  items: EntitySuggestionItem[];
  ok: boolean;
}> {
  try {
    return { items: await api.getSeriesSuggestions(), ok: true };
  } catch (err) {
    logger.warn('EntitySuggestionsProvider', 'シリーズの候補ランキングの取得に失敗しました', {
      err
    });
    return { items: [], ok: false };
  }
}

/**
 * 作者・出版社・シリーズの候補ランキングを配る Provider。
 * アプリ起動時の master-data スナップショットには相乗りせず、
 * Add / Edit Shell に置いて「フォームを開くたびに1回取得する」形にする。
 * `refreshKey` が変わったときも取り直す（追加画面で保存した後、作られた作者 / サークルを既存として扱うため）。
 */
export const EntitySuggestionsProvider: React.FC<{
  children: React.ReactNode;
  refreshKey?: number;
}> = ({ children, refreshKey }) => {
  const [data, setData] = useState<EntitySuggestionsState>(defaultState);

  const refresh = useCallback(async () => {
    // 候補は補助情報なので、失敗しても空のまま読み込み完了扱いにしてフォームを開けるままにする。
    // 縮退は各 fetch 内に閉じ込めてあるため、ここで Promise.all にしても片方の失敗が他方を消さない
    const [people, series] = await Promise.all([
      fetchPeopleSuggestions(),
      fetchSeriesSuggestions()
    ]);
    setData({
      creators: people.creators,
      publishers: people.publishers,
      series: series.items,
      isLoaded: true,
      seriesLoaded: series.ok
    });
  }, []);

  useEffect(() => {
    // 失敗は各 fetch 内の try/catch で握り潰す契約なので待たない（void で意図を明示）
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 初回 / refreshKey 変化時の候補ランキング取得
    void refresh();
  }, [refresh, refreshKey]);

  const value = useMemo<EntitySuggestionsContextValue>(
    () => ({ ...data, refresh }),
    [data, refresh]
  );

  return (
    <EntitySuggestionsContext.Provider value={value}>{children}</EntitySuggestionsContext.Provider>
  );
};

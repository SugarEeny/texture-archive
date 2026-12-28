import { createContext } from 'react';
import type { EntitySuggestionItem } from '../services/api';

export interface EntitySuggestionsContextValue {
  creators: EntitySuggestionItem[];
  publishers: EntitySuggestionItem[];
  series: EntitySuggestionItem[];
  isLoaded: boolean;
  /**
   * series の取得に**成功した**か。失敗時も空配列へ縮退するため、`series.length === 0` では
   * 「シリーズが1件も無い」と「取れなかった」を区別できない。
   * 「この名前は新規か」のような**全件を知っている前提の判定**はこのフラグで守ること。
   */
  seriesLoaded: boolean;
  /** 候補ランキングを取り直す。モーダルから人物 / シリーズを新規作成した後に呼ぶ */
  refresh: () => Promise<void>;
}

export const EntitySuggestionsContext = createContext<EntitySuggestionsContextValue>({
  creators: [],
  publishers: [],
  series: [],
  isLoaded: false,
  seriesLoaded: false,
  refresh: async () => {}
});

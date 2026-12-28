/**
 * 責務: クリエイター / パブリッシャー一覧の表示形式（カード/リスト）を primitive で購読する
 * 利用元: TagsPage（クリエイター / パブリッシャー / シリーズ一覧はギャラリーカード固定で使わない。EntityPickerHeader は型 PeopleViewMode だけ共用）
 * 依存: peopleViewStore
 */
import { useSyncExternalStore } from 'react';
import {
  subscribePeopleView,
  getPeopleViewMode,
  type PeopleViewMode
} from '../utils/peopleViewStore';

export function usePeopleViewMode(): PeopleViewMode {
  return useSyncExternalStore(subscribePeopleView, getPeopleViewMode);
}

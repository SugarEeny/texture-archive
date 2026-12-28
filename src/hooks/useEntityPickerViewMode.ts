/**
 * 責務: 人物選択モーダルの表示形式（カード / コンパクト行）を primitive で購読する
 * 利用元: 人物選択モーダル
 * 依存: entityPickerViewStore
 */
import { useSyncExternalStore } from 'react';
import {
  subscribeEntityPickerView,
  getEntityPickerViewMode,
  type EntityPickerViewMode
} from '../utils/entityPickerViewStore';

export function useEntityPickerViewMode(): EntityPickerViewMode {
  return useSyncExternalStore(subscribeEntityPickerView, getEntityPickerViewMode);
}

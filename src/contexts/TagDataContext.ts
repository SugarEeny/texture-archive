import { createContext } from 'react';
import type { TagCategory, TagSuggestion } from '../services/api';

export interface TagDataContextValue {
  allTags: TagSuggestion[];
  tagCategories: TagCategory[];
  isLoaded: boolean;
  addTagLocal: (tag: TagSuggestion) => void;
  /**
   * タグマスタをサーバーから取り直す。
   * 統合・分割のようにタグ本体を書き換える操作の後に呼ぶ
   * （`addTagLocal` は「追加」しかローカル反映できないため）。
   */
  refresh: () => Promise<void>;
}

export const TagDataContext = createContext<TagDataContextValue>({
  allTags: [],
  tagCategories: [],
  isLoaded: false,
  addTagLocal: () => {},
  refresh: async () => {}
});

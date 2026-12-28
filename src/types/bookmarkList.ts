// ブックマークリストの型は server 側を唯一の正とし、type-only で再 export する
// （src/types/playlist.ts と同じ取り決め。手で写すと片方だけ増えても typecheck が通る）。
export type {
  BookmarkListDto,
  BookmarkListItemDto,
  BookmarkListFileDto,
  BookmarkListItemUnavailable
} from '../../server/helpers/bookmarkList/schema';
export { MAX_BOOKMARK_LIST_ITEMS } from '../../server/helpers/bookmarkList/schema';

import type { BookmarkListDetailBase } from '../../server/helpers/bookmarkList/schema';
import type { Content } from './ui';

/** 詳細。作品（contents）は閲覧者の権限で解決済み（見えない作品は items にだけ残る） */
export interface BookmarkListDetail extends BookmarkListDetailBase {
  contents: Content[];
}

/** メタの部分更新 */
export interface BookmarkListPatch {
  name?: string;
  icon?: string;
  isShared?: boolean;
}

/** 項目を入れる時の任意の写し。小説だけが使う */
export interface BookmarkListItemMeta {
  excerpt?: string;
  chapterTitle?: string;
}

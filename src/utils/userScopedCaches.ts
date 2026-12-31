import { invalidateViewerSettingsCache } from './viewerSettingsCache';
import { invalidateCustomViews } from './customViewsStore';
import { invalidateFavorites } from './favoritesStore';
import { invalidateContentLists } from './contentListsStore';
import { invalidatePlaylists } from './playlistsStore';
import { invalidateBookmarkLists } from './bookmarkListsStore';
import { invalidateDashboards } from './dashboardsStore';
import { invalidateHomeSetting } from './homeSettingStore';
import { invalidateNewBadgeSetting } from './newBadgeSettingStore';
import { invalidateBookmarkListPlaybackSetting } from './bookmarkListPlaybackSettingStore';
import { invalidateSharedVisibilitySetting } from './sharedVisibilitySettingStore';
import { invalidateTagOrderSetting } from './tagOrderSettingStore';
import { invalidateInboxCounts } from './inboxCountsStore';
import { closeServerEvents } from './serverEventsStore';
import { clearAllCache as clearContentsCache } from '../hooks/useContentsCache';

/**
 * ユーザー単位のデータを持つモジュールレベルキャッシュを一括で捨てる。
 *
 * ログアウトはページリロードを伴わず、AuthProvider が setUser(null) して
 * ログイン画面を出すだけ。無効化しないと、同じタブで別ユーザーがログインした時に
 * 前ユーザーのビューア設定・カスタムビュー・進捗入り一覧がそのまま見えてしまう。
 *
 * **ユーザー単位のキャッシュを新設したらここに登録すること。**
 */
export function clearUserScopedCaches(): void {
  invalidateViewerSettingsCache();
  invalidateCustomViews();
  invalidateFavorites();
  invalidateContentLists();
  invalidatePlaylists();
  invalidateBookmarkLists();
  invalidateDashboards();
  invalidateHomeSetting();
  invalidateNewBadgeSetting();
  invalidateBookmarkListPlaybackSetting();
  invalidateSharedVisibilitySetting();
  invalidateTagOrderSetting();
  invalidateInboxCounts();
  closeServerEvents();
  clearContentsCache();
}

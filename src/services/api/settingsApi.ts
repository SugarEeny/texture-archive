import type { CompletionListConfig } from '../../types/ui';
import type { ContentsViewSettings } from '../../types/contentsView';
import type { CustomView } from '../../types/customView';
import type { HomeSetting } from '../../types/homeSetting';
import type { NewBadgeSetting } from '../../types/newBadgeSetting';
import type { TagOrderSetting } from '../../types/tagOrder';
import type { BookmarkListPlaybackSetting } from '../../types/bookmarkListPlaybackSetting';
import type { SharedVisibilitySetting } from '../../types/sharedVisibilitySetting';
import type { ViewerSettings } from '../../types/viewer';
import type { ServerInfo } from '../../types/video';
import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';

export interface SettingsApi {
  getViewerSettings: () => Promise<ViewerSettings>;
  putViewerSettings: (settings: ViewerSettings) => Promise<ViewerSettings>;
  getServerInfo: () => Promise<ServerInfo>;
  getCompletionListsConfig: () => Promise<CompletionListConfig[]>;
  updateCompletionListsConfig: (lists: CompletionListConfig[]) => Promise<CompletionListConfig[]>;
  /**
   * 注意: 2026-08 の設計変更で /contents は表示設定を端末ローカルへ即時保存する方式になり、
   * このメソッドはもう呼ばれない（src/utils/contentsViewStore.ts 参照）。削除はせず温存
   * している（将来のカスタム一覧ページ用のプリセット機能で使う想定）
   */
  getContentsViewSettings: () => Promise<ContentsViewSettings>;
  putContentsViewSettings: (settings: ContentsViewSettings) => Promise<ContentsViewSettings>;
  /** 作品一覧のカスタムビュー。配列の順序が表示順を兼ねるため常に丸ごと差し替える */
  getCustomViews: () => Promise<CustomView[]>;
  updateCustomViews: (views: CustomView[]) => Promise<CustomView[]>;
  /** `/` の行き先（アカウントに紐づく個人設定） */
  getHomeSetting: () => Promise<HomeSetting>;
  putHomeSetting: (setting: HomeSetting) => Promise<HomeSetting>;
  /** 新着バッジの個人設定 */
  getNewBadgeSetting: () => Promise<NewBadgeSetting>;
  putNewBadgeSetting: (setting: NewBadgeSetting) => Promise<NewBadgeSetting>;
  getTagOrderSetting: () => Promise<TagOrderSetting>;
  putTagOrderSetting: (setting: TagOrderSetting) => Promise<TagOrderSetting>;
  /** ブックマークリストの連続再生の個人設定 */
  getBookmarkListPlaybackSetting: () => Promise<BookmarkListPlaybackSetting>;
  putBookmarkListPlaybackSetting: (
    setting: BookmarkListPlaybackSetting
  ) => Promise<BookmarkListPlaybackSetting>;
  /** 他のユーザーの共有を表示するかの個人設定 */
  getSharedVisibilitySetting: () => Promise<SharedVisibilitySetting>;
  putSharedVisibilitySetting: (
    setting: SharedVisibilitySetting
  ) => Promise<SharedVisibilitySetting>;
}

export const settingsApi: SettingsApi = {
  getViewerSettings: async () => {
    const r = await apiFetch(`${API_BASE}/settings/viewer`);
    if (!r.ok) throw new Error('ビューアー設定の取得に失敗しました');
    return r.json();
  },

  putViewerSettings: async (settings) => {
    const r = await apiFetch(`${API_BASE}/settings/viewer`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error || 'ビューアー設定の更新に失敗しました');
    }
    return r.json();
  },

  getServerInfo: async () => {
    const r = await apiFetch(`${API_BASE}/server-info`);
    if (!r.ok) throw new Error('サーバー情報の取得に失敗しました');
    return r.json();
  },

  getCompletionListsConfig: async () => {
    const r = await apiFetch(`${API_BASE}/settings/completion-lists`);
    if (!r.ok) throw new Error('読了リスト設定の取得に失敗しました');
    return r.json();
  },

  updateCompletionListsConfig: async (lists) => {
    const r = await apiFetch(`${API_BASE}/settings/completion-lists`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(lists)
    });
    if (!r.ok) throw new Error('読了リスト設定の保存に失敗しました');
    return r.json();
  },

  getContentsViewSettings: async () => {
    const r = await apiFetch(`${API_BASE}/settings/contents-view`);
    if (!r.ok) throw new Error('作品一覧の表示設定の取得に失敗しました');
    return r.json();
  },

  putContentsViewSettings: async (settings) => {
    const r = await apiFetch(`${API_BASE}/settings/contents-view`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
    if (!r.ok) throw new Error('作品一覧の表示設定の保存に失敗しました');
    return r.json();
  },

  getCustomViews: async () => {
    const r = await apiFetch(`${API_BASE}/settings/views`);
    if (!r.ok) throw new Error('カスタムビューの取得に失敗しました');
    return r.json();
  },

  updateCustomViews: async (views) => {
    const r = await apiFetch(`${API_BASE}/settings/views`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(views)
    });
    if (!r.ok) throw new Error('カスタムビューの保存に失敗しました');
    return r.json();
  },

  getHomeSetting: async () => {
    const r = await apiFetch(`${API_BASE}/settings/home`);
    if (!r.ok) throw new Error('ホームの表示先の取得に失敗しました');
    return r.json();
  },

  putHomeSetting: async (setting) => {
    const r = await apiFetch(`${API_BASE}/settings/home`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setting)
    });
    if (!r.ok) throw new Error('ホームの表示先の保存に失敗しました');
    return r.json();
  },

  getNewBadgeSetting: async () => {
    const r = await apiFetch(`${API_BASE}/settings/new-badge`);
    if (!r.ok) throw new Error('新着バッジの設定の取得に失敗しました');
    return r.json();
  },

  putNewBadgeSetting: async (setting) => {
    const r = await apiFetch(`${API_BASE}/settings/new-badge`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setting)
    });
    if (!r.ok) throw new Error('新着バッジの設定の保存に失敗しました');
    return r.json();
  },

  getTagOrderSetting: async () => {
    const r = await apiFetch(`${API_BASE}/settings/tag-order`);
    if (!r.ok) throw new Error('タグの並び順の設定の取得に失敗しました');
    return r.json();
  },

  putTagOrderSetting: async (setting) => {
    const r = await apiFetch(`${API_BASE}/settings/tag-order`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setting)
    });
    if (!r.ok) throw new Error('タグの並び順の設定の保存に失敗しました');
    return r.json();
  },

  getBookmarkListPlaybackSetting: async () => {
    const r = await apiFetch(`${API_BASE}/settings/bookmark-list-playback`);
    if (!r.ok) throw new Error('ブックマークリストの連続再生の設定の取得に失敗しました');
    return r.json();
  },

  putBookmarkListPlaybackSetting: async (setting) => {
    const r = await apiFetch(`${API_BASE}/settings/bookmark-list-playback`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setting)
    });
    if (!r.ok) throw new Error('ブックマークリストの連続再生の設定の保存に失敗しました');
    return r.json();
  },

  getSharedVisibilitySetting: async () => {
    const r = await apiFetch(`${API_BASE}/settings/shared-visibility`);
    if (!r.ok) throw new Error('共有の表示設定の取得に失敗しました');
    return r.json();
  },

  putSharedVisibilitySetting: async (setting) => {
    const r = await apiFetch(`${API_BASE}/settings/shared-visibility`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setting)
    });
    if (!r.ok) throw new Error('共有の表示設定の保存に失敗しました');
    return r.json();
  }
};

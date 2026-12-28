/**
 * 責務: ブックマークリストの連続再生の個人設定（UserSetting の `bookmarkListPlayback`）の単一ストア
 * 利用元: 設定画面（useBookmarkListPlaybackSetting）/ 連続再生を使う画面（取得は使う側が始める）
 * 依存: createUserSettingStore / api.getBookmarkListPlaybackSetting / api.putBookmarkListPlaybackSetting
 * 注意: 保存は常に全キーを送る（サーバーは丸ごと差し替え）。
 */
import { api } from '../services/api';
import { createUserSettingStore } from './createUserSettingStore';
import type { BookmarkListPlaybackSetting } from '../types/bookmarkListPlaybackSetting';

const store = createUserSettingStore<BookmarkListPlaybackSetting>(
  () => api.getBookmarkListPlaybackSetting(),
  (v) => api.putBookmarkListPlaybackSetting(v),
  'bookmarkListPlaybackSettingStore'
);

/** 購読し、未取得なら取得を始める。null は未取得 */
export const useBookmarkListPlaybackSetting = store.useValue;
/** 購読するだけ（取得は始めない）。未取得なら null */
export const useBookmarkListPlaybackSettingReadOnly = store.useValueReadOnly;
export const useBookmarkListPlaybackSettingLoadFailed = store.useLoadFailed;
export const ensureBookmarkListPlaybackSettingLoaded = store.ensureLoaded;
export const getBookmarkListPlaybackSettingSnapshot = store.getSnapshot;

/** 保存する。先に反映し、失敗したら戻す。成功したら true */
export const saveBookmarkListPlaybackSetting = (
  next: BookmarkListPlaybackSetting
): Promise<boolean> => store.save(next);

/** ユーザー切替時に userScopedCaches から呼ぶ */
export const invalidateBookmarkListPlaybackSetting = store.invalidate;

/** テスト専用 */
export const resetBookmarkListPlaybackSettingForTest = store.reset;

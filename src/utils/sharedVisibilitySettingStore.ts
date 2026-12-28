/**
 * 責務: 他のユーザーの共有を表示するかの個人設定（UserSetting の `sharedVisibility`）の単一ストア
 * 利用元: サイドバー・ブックマークリスト一覧 / 設定画面
 * 依存: createUserSettingStore / api.getSharedVisibilitySetting / api.putSharedVisibilitySetting
 * 注意: 未取得は null。取得に失敗したら既定（表示する）へ倒す（共有が見えなくなるより安全側）。
 *       保存は全欄を送る（サーバーは丸ごと差し替え）。
 */
import { api } from '../services/api';
import { createUserSettingStore } from './createUserSettingStore';
import type { SharedVisibilitySetting } from '../types/sharedVisibilitySetting';

export const DEFAULT_SHARED_VISIBILITY: SharedVisibilitySetting = {
  bookmarkLists: true,
  contentLists: true,
  playlists: true,
  dashboards: true
};

const store = createUserSettingStore<SharedVisibilitySetting>(
  () => api.getSharedVisibilitySetting(),
  (v) => api.putSharedVisibilitySetting(v),
  'sharedVisibilitySettingStore'
);

function withFallback(value: SharedVisibilitySetting | null, failed: boolean) {
  return value ?? (failed ? DEFAULT_SHARED_VISIBILITY : null);
}

/** 購読し、未取得なら取得を始める。null は未取得、取得失敗は既定 */
export function useSharedVisibilitySetting(): SharedVisibilitySetting | null {
  const value = store.useValue();
  const failed = store.useLoadFailed();
  return withFallback(value, failed);
}

/** 購読するだけ（取得は始めない）。未取得なら null、取得失敗は既定 */
export function useSharedVisibilitySettingReadOnly(): SharedVisibilitySetting | null {
  const value = store.useValueReadOnly();
  const failed = store.useLoadFailed();
  return withFallback(value, failed);
}

export const ensureSharedVisibilitySettingLoaded = store.ensureLoaded;
export const getSharedVisibilitySettingSnapshot = store.getSnapshot;

/** 保存する。先に反映し、失敗したら戻す。成功したら true */
export const saveSharedVisibilitySetting = (next: SharedVisibilitySetting): Promise<boolean> =>
  store.save(next);

/** ユーザー切替時に userScopedCaches から呼ぶ */
export const invalidateSharedVisibilitySetting = store.invalidate;

/** テスト専用 */
export const resetSharedVisibilitySettingForTest = store.reset;

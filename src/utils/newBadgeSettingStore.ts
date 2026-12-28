/**
 * 責務: 新着バッジの個人設定（UserSetting の `newBadge`）の単一ストア
 * 利用元: AppLayout（取得の起点）/ 設定画面（useNewBadgeSetting）/ 作品カードの葉部品（useNewBadgeSettingReadOnly）
 * 依存: createUserSettingStore / api.getNewBadgeSetting / api.putNewBadgeSetting
 * 注意: 保存は常に 4 キー全部を送る（サーバーは丸ごと差し替え）。カードは取得を始めない
 *       読み取り専用フックを使う（カード数ぶんの effect を立てない）。
 */
import { api } from '../services/api';
import { createUserSettingStore } from './createUserSettingStore';
import type { NewBadgeSetting } from '../types/newBadgeSetting';

const store = createUserSettingStore<NewBadgeSetting>(
  () => api.getNewBadgeSetting(),
  (v) => api.putNewBadgeSetting(v),
  'newBadgeSettingStore'
);

/** 購読し、未取得なら取得を始める。null は未取得 */
export const useNewBadgeSetting = store.useValue;
/** 購読するだけ（取得は始めない）。未取得なら null */
export const useNewBadgeSettingReadOnly = store.useValueReadOnly;
export const useNewBadgeSettingLoadFailed = store.useLoadFailed;
export const ensureNewBadgeSettingLoaded = store.ensureLoaded;
export const getNewBadgeSettingSnapshot = store.getSnapshot;

/** 保存する。先に反映し、失敗したら戻す。成功したら true */
export const saveNewBadgeSetting = (next: NewBadgeSetting): Promise<boolean> => store.save(next);

/** ユーザー切替時に userScopedCaches から呼ぶ */
export const invalidateNewBadgeSetting = store.invalidate;

/** テスト専用 */
export const resetNewBadgeSettingForTest = store.reset;

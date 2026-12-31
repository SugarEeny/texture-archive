/**
 * 責務: タグの候補の並び順の個人設定（UserSetting の `tagOrder`）の単一ストア
 * 利用元: AppLayout（取得の起点）/ 設定画面（useTagOrderSetting）/ タグの候補を出す所（useOrderedTags）
 * 依存: createUserSettingStore / api.getTagOrderSetting / api.putTagOrderSetting
 */
import { api } from '../services/api';
import { createUserSettingStore } from './createUserSettingStore';
import type { TagOrder, TagOrderSetting } from '../types/tagOrder';

const store = createUserSettingStore<TagOrderSetting>(
  () => api.getTagOrderSetting(),
  (v) => api.putTagOrderSetting(v),
  'tagOrderSettingStore'
);

/** 購読し、未取得なら取得を始める。null は未取得 */
export const useTagOrderSetting = store.useValue;
export const useTagOrderSettingLoadFailed = store.useLoadFailed;

/** 今の並び順（取得は始めない）。未取得・取得失敗の間は既定の使用件数の多い順 */
export const useTagOrder = (): TagOrder => store.useValueReadOnly()?.order ?? 'usage';

/** 保存する。先に反映し、失敗したら戻す。成功したら true */
export const saveTagOrderSetting = (next: TagOrderSetting): Promise<boolean> => store.save(next);

/** ユーザー切替時に userScopedCaches から呼ぶ */
export const invalidateTagOrderSetting = store.invalidate;

/** テスト専用 */
export const resetTagOrderSettingForTest = store.reset;

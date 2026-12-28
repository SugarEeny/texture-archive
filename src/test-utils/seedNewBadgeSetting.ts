import { vi } from 'vitest';
import { api } from '../services/api';
import { saveNewBadgeSetting } from '../utils/newBadgeSettingStore';
import type { NewBadgeSetting } from '../types/newBadgeSetting';

const DEFAULT: NewBadgeSetting = { enabled: true, days: 7, basis: 'created', hideOpened: true };

/**
 * 新着バッジの設定をストアへ直接入れる（API の PUT は握りつぶす）。
 * render の前に await する。消費側テストの beforeEach で resetNewBadgeSettingForTest() を先に呼ぶこと。
 */
export async function seedNewBadgeSetting(overrides: Partial<NewBadgeSetting> = {}): Promise<void> {
  vi.spyOn(api, 'putNewBadgeSetting').mockResolvedValue(undefined as never);
  await saveNewBadgeSetting({ ...DEFAULT, ...overrides });
}

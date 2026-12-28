import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ViewerSettings } from '../types/viewer';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from './document/viewerSettings';

vi.mock('../services/api', () => ({
  api: {
    getViewerSettings: vi.fn(),
    putViewerSettings: vi.fn()
  }
}));

import { api } from '../services/api';
import {
  fetchViewerSettings,
  saveViewerSettings,
  resetViewerSettingsCacheForTest
} from './viewerSettingsCache';

const surface = {
  direction: 'ltr',
  layout: 'single',
  imageGap: 0,
  pageMode: 'paged'
} as const;
const textSurface = { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS };
const mockSettings: ViewerSettings = {
  manga: { pc: surface, sp: surface },
  cg: { pc: surface, sp: surface },
  image: { pc: surface, sp: surface },
  text: { pc: textSurface, sp: textSurface },
  imageCommon: { interpolation: 'auto', interpolationRules: [], fitUpscale: false }
};

describe('viewerSettingsCache', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetViewerSettingsCacheForTest();
  });

  it('並行して2回呼んでも getViewerSettings は1回だけ発行され同じ値を返す', async () => {
    vi.mocked(api.getViewerSettings).mockResolvedValue(mockSettings);
    const [a, b] = await Promise.all([fetchViewerSettings(), fetchViewerSettings()]);
    expect(api.getViewerSettings).toHaveBeenCalledTimes(1);
    expect(a).toBe(mockSettings);
    expect(b).toBe(mockSettings);
  });

  it('reject 後はキャッシュが破棄され、再呼び出しで再フェッチする', async () => {
    const err = new Error('取得失敗');
    vi.mocked(api.getViewerSettings).mockRejectedValueOnce(err).mockResolvedValueOnce(mockSettings);
    await expect(fetchViewerSettings()).rejects.toBe(err);
    // 破棄処理（別参照に付けた catch）のマイクロタスクを確実に消化してから再呼び出しする
    await new Promise((r) => setTimeout(r, 0));
    await expect(fetchViewerSettings()).resolves.toBe(mockSettings);
    expect(api.getViewerSettings).toHaveBeenCalledTimes(2);
  });

  it('saveViewerSettings 後の fetchViewerSettings は保存値を返す（GET は再発行しない）', async () => {
    vi.mocked(api.getViewerSettings).mockResolvedValue(mockSettings);
    const saved: ViewerSettings = {
      ...mockSettings,
      manga: { pc: { ...surface, imageGap: 8 }, sp: surface }
    };
    vi.mocked(api.putViewerSettings).mockResolvedValue(saved);
    await fetchViewerSettings();
    await expect(saveViewerSettings(saved)).resolves.toBe(saved);
    await expect(fetchViewerSettings()).resolves.toBe(saved);
    expect(api.getViewerSettings).toHaveBeenCalledTimes(1);
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../services/imageImportSettingsApi', () => ({
  getImageImportSettings: vi.fn(),
  putImageImportSettings: vi.fn()
}));

import {
  getImageImportSettings,
  putImageImportSettings,
  type ImageImportSettings
} from '../services/imageImportSettingsApi';
import { useImageImportSettings } from './useImageImportSettings';

const mockGet = vi.mocked(getImageImportSettings);
const mockPut = vi.mocked(putImageImportSettings);

const fixture = (): ImageImportSettings => ({
  icon: { resize: { enabled: false, maxSize: 512 }, webp: { enabled: false, quality: 80 } },
  banner: { resize: { enabled: false, maxSize: 1600 }, webp: { enabled: false, quality: 80 } }
});

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockResolvedValue(fixture());
  mockPut.mockImplementation(async (s) => s);
});

async function renderLoaded() {
  const view = renderHook(() => useImageImportSettings());
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
}

describe('useImageImportSettings', () => {
  it('マウント時に設定を取得する', async () => {
    const { result } = await renderLoaded();
    expect(result.current.settings).toEqual(fixture());
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('取得に失敗しても loading を解除し、値は null のままにする', async () => {
    mockGet.mockRejectedValue(new Error('取得できません'));
    const { result } = await renderLoaded();
    expect(result.current.settings).toBeNull();
  });

  it('patchTarget は対象と項目の入れ子をマージした全体を PUT する', async () => {
    // サーバーは丸ごと差し替えなので、部分送信すると他のキーが既定へ戻る
    const { result } = await renderLoaded();

    act(() => result.current.patchTarget('banner', 'resize', { enabled: true }));

    const expected = fixture();
    expected.banner.resize.enabled = true;
    expect(mockPut).toHaveBeenCalledWith(expected);
    expect(result.current.settings).toEqual(expected);
  });

  it('同じ対象の別の項目・別の対象の値は変えない', async () => {
    const { result } = await renderLoaded();

    act(() => result.current.patchTarget('icon', 'webp', { enabled: true, quality: 60 }));

    expect(result.current.settings?.icon.webp).toEqual({ enabled: true, quality: 60 });
    expect(result.current.settings?.icon.resize).toEqual(fixture().icon.resize);
    expect(result.current.settings?.banner).toEqual(fixture().banner);
  });

  it('保存に失敗したら楽観更新を巻き戻す', async () => {
    mockPut.mockRejectedValue(new Error('Forbidden'));
    const { result } = await renderLoaded();

    act(() => result.current.patchTarget('icon', 'resize', { maxSize: 256 }));
    expect(result.current.settings?.icon.resize.maxSize).toBe(256);

    await waitFor(() => expect(result.current.settings?.icon.resize.maxSize).toBe(512));
  });
});

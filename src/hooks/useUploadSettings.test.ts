import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../services/uploadSettingsApi', () => ({
  getUploadSettings: vi.fn(),
  putUploadSettings: vi.fn()
}));

import { getUploadSettings, putUploadSettings } from '../services/uploadSettingsApi';
import { useUploadSettings } from './useUploadSettings';
import type { UploadsSettings } from '../services/uploadSettingsApi';

const mockGet = vi.mocked(getUploadSettings);
const mockPut = vi.mocked(putUploadSettings);

const settingsFixture = (): UploadsSettings => ({
  maxFileBytes: 50 * 1024 * 1024 * 1024,
  diskReserveBytes: 1024 * 1024 * 1024,
  inboxFilesTotalBytes: 64 * 1024 * 1024 * 1024,
  inboxMainKindOrder: ['images', 'video', 'audio', 'text', 'other'],
  inboxVariantContentTypes: { images: 'cg', audio: 'voice' },
  taskHistoryRetentionDays: 365
});

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockResolvedValue(settingsFixture());
  mockPut.mockImplementation(async (s) => s);
});

async function renderLoaded() {
  const view = renderHook(() => useUploadSettings());
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
}

describe('useUploadSettings', () => {
  it('マウント時に設定を取得する', async () => {
    const { result } = await renderLoaded();

    expect(result.current.settings).toEqual(settingsFixture());
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('取得に失敗しても loading を解除し、値は null のままにする', async () => {
    mockGet.mockRejectedValue(new Error('取得できません'));
    const { result } = await renderLoaded();

    expect(result.current.settings).toBeNull();
  });

  it('patchSettings は現在値にパッチを当てた全体を PUT する', async () => {
    // サーバーは受け取った形でそのまま保存するため、部分送信すると他キーが既定へ戻る
    const { result } = await renderLoaded();

    act(() => result.current.patchSettings({ maxFileBytes: 10 * 1024 * 1024 * 1024 }));

    expect(mockPut).toHaveBeenCalledWith({
      ...settingsFixture(),
      maxFileBytes: 10 * 1024 * 1024 * 1024
    });
    expect(result.current.settings?.maxFileBytes).toBe(10 * 1024 * 1024 * 1024);
  });

  it('保存に失敗したら楽観更新を巻き戻す', async () => {
    // PUT /settings/uploads は admin 限定。403 のときに UI が嘘をつかないようにする
    mockPut.mockRejectedValue(new Error('Forbidden'));
    const { result } = await renderLoaded();

    act(() => result.current.patchSettings({ diskReserveBytes: 2 * 1024 * 1024 * 1024 }));
    expect(result.current.settings?.diskReserveBytes).toBe(2 * 1024 * 1024 * 1024);

    await waitFor(() => expect(result.current.settings?.diskReserveBytes).toBe(1024 * 1024 * 1024));
  });
});

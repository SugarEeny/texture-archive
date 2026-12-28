import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('../../services/uploadSettingsApi', () => ({
  getUploadSettings: vi.fn(),
  putUploadSettings: vi.fn()
}));

import { getUploadSettings, type UploadsSettings } from '../../services/uploadSettingsApi';
import { useInboxMainKindOrder } from './useInboxMainKindOrder';

const mockGet = vi.mocked(getUploadSettings);
const SETTINGS: UploadsSettings = {
  maxFileBytes: 1024 ** 3,
  diskReserveBytes: 1024 ** 3,
  inboxFilesTotalBytes: 1024 ** 3,
  inboxMainKindOrder: ['audio', 'images', 'video', 'text', 'other'],
  inboxVariantContentTypes: { images: 'manga', audio: 'audio' },
  taskHistoryRetentionDays: 365
};
const DEFAULT_ENV = {
  kindOrder: ['images', 'video', 'audio', 'text', 'other'],
  variantDefaults: { images: 'cg', audio: 'voice' },
  existingVariantCount: 2
};

// 注意: `beforeEach(() => mockGet.mockReset())` と書くとモックが戻り値（= 後始末関数）として呼ばれる
beforeEach(() => {
  mockGet.mockReset();
});

describe('useInboxMainKindOrder', () => {
  it('無効の間は読まず既定値を返す', () => {
    const { result } = renderHook(() =>
      useInboxMainKindOrder({ enabled: false, existingVariantCount: 2 })
    );
    expect(mockGet).not.toHaveBeenCalled();
    expect(result.current).toEqual(DEFAULT_ENV);
  });

  it('読み込み中は既定値、読み込めたら設定の値（existingVariantCount はそのまま）', async () => {
    mockGet.mockResolvedValue(SETTINGS);
    const { result } = renderHook(() =>
      useInboxMainKindOrder({ enabled: true, existingVariantCount: 2 })
    );
    expect(result.current).toEqual(DEFAULT_ENV);
    await waitFor(() =>
      expect(result.current).toEqual({
        kindOrder: ['audio', 'images', 'video', 'text', 'other'],
        variantDefaults: { images: 'manga', audio: 'audio' },
        existingVariantCount: 2
      })
    );
  });

  it('壊れた優先順（重複・欠け・未知）は正規化して返す', async () => {
    mockGet.mockResolvedValue({
      ...SETTINGS,
      inboxMainKindOrder: [
        'text',
        'text',
        'movie'
      ] as unknown as UploadsSettings['inboxMainKindOrder']
    });
    const { result } = renderHook(() =>
      useInboxMainKindOrder({ enabled: true, existingVariantCount: 0 })
    );
    await waitFor(() => expect(result.current.kindOrder[0]).toBe('text'));
    expect(result.current.kindOrder).toEqual(['text', 'images', 'video', 'audio', 'other']);
  });

  it('失敗したら既定値のまま', async () => {
    mockGet.mockRejectedValue(new Error('403'));
    const { result } = renderHook(() =>
      useInboxMainKindOrder({ enabled: true, existingVariantCount: 2 })
    );
    await act(async () => {});
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(result.current).toEqual(DEFAULT_ENV);
  });
});

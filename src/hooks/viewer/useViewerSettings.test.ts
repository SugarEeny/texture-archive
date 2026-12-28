import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useViewerSettings } from './useViewerSettings';
import { resetViewerSettingsCacheForTest } from '../../utils/viewerSettingsCache';
import type { ViewerSettings } from '../../types/viewer';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../utils/document/viewerSettings';

const pcSurface = { direction: 'rtl', layout: 'spread', imageGap: 0, pageMode: 'paged' } as const;
const spSurface = { direction: 'rtl', layout: 'single', imageGap: 0, pageMode: 'paged' } as const;
const textSurface = DEFAULT_DOCUMENT_VIEWER_SETTINGS;

const mockSettings: ViewerSettings = {
  manga: { pc: pcSurface, sp: spSurface },
  cg: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  image: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  text: { pc: textSurface, sp: textSurface },
  imageCommon: { interpolation: 'auto', interpolationRules: [], fitUpscale: false }
};

vi.mock('../../services/api', () => ({
  api: {
    getViewerSettings: vi.fn(),
    putViewerSettings: vi.fn()
  }
}));

import { api } from '../../services/api';

const originalInnerWidth = window.innerWidth;

afterEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, writable: true });
});

describe('useViewerSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetViewerSettingsCacheForTest();
    vi.mocked(api.getViewerSettings).mockResolvedValue(mockSettings);
    vi.mocked(api.putViewerSettings).mockResolvedValue(mockSettings);
  });

  it('PC (width=1440) では manga.pc を返す', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true });
    const { result } = renderHook(() => useViewerSettings('manga'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.settings).toEqual(pcSurface);
  });

  it('SP (width=390) では manga.sp を返す', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, writable: true });
    const { result } = renderHook(() => useViewerSettings('manga'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.settings).toEqual(spSurface);
  });

  it('contentTypeId が cg の場合は cg.pc settings を返す（PC 幅）', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true });
    const { result } = renderHook(() => useViewerSettings('cg'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.settings?.direction).toBe('ltr');
  });

  it('update を呼ぶと putViewerSettings が呼ばれ resolved surface のみ更新される（PC）', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true });
    const updatedSurface = {
      direction: 'ltr' as const,
      layout: 'single' as const,
      imageGap: 0,
      pageMode: 'paged' as const
    };
    const updatedSettings: ViewerSettings = {
      ...mockSettings,
      manga: { pc: updatedSurface, sp: spSurface }
    };
    vi.mocked(api.putViewerSettings).mockResolvedValue(updatedSettings);
    const { result } = renderHook(() => useViewerSettings('manga'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.update(updatedSurface);
    });
    const calledWith = vi.mocked(api.putViewerSettings).mock.calls[0][0];
    // PC surface のみ更新され SP surface は保持される
    expect(calledWith.manga.pc).toEqual(updatedSurface);
    expect(calledWith.manga.sp).toEqual(spSurface);
    expect(result.current.settings?.direction).toBe('ltr');
  });

  it('update は SP surface のみ更新し PC は保持する（SP）', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, writable: true });
    const newSpSurface = {
      direction: 'ltr' as const,
      layout: 'single' as const,
      imageGap: 4,
      pageMode: 'paged' as const
    };
    vi.mocked(api.putViewerSettings).mockImplementation(async (s) => s);
    const { result } = renderHook(() => useViewerSettings('manga'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.update(newSpSurface);
    });
    const calledWith = vi.mocked(api.putViewerSettings).mock.calls[0][0];
    // SP surface のみ更新され PC surface は保持される
    expect(calledWith.manga.sp).toEqual(newSpSurface);
    expect(calledWith.manga.pc).toEqual(pcSurface);
  });

  it('getViewerSettings 失敗時は settings が null のまま', async () => {
    vi.mocked(api.getViewerSettings).mockRejectedValue(new Error('fetch error'));
    const { result } = renderHook(() => useViewerSettings('manga'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.settings).toBeNull();
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useFitUpscale } from './useFitUpscale';
import { resetViewerSettingsCacheForTest } from '../../utils/viewerSettingsCache';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../utils/document/viewerSettings';
import type { ViewerSettings } from '../../types/viewer';

vi.mock('../../services/api', () => ({
  api: { getViewerSettings: vi.fn(), putViewerSettings: vi.fn() }
}));

import { api } from '../../services/api';

const surface = {
  direction: 'ltr' as const,
  layout: 'single' as const,
  imageGap: 0,
  pageMode: 'paged' as const
};

const buildSettings = (fitUpscale: boolean): ViewerSettings => ({
  manga: { pc: surface, sp: surface },
  cg: { pc: surface, sp: surface },
  image: { pc: surface, sp: surface },
  text: {
    pc: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS },
    sp: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS }
  },
  imageCommon: { interpolation: 'auto', interpolationRules: [], fitUpscale }
});

beforeEach(() => {
  vi.clearAllMocks();
  resetViewerSettingsCacheForTest();
});

describe('useFitUpscale', () => {
  it('取得前は引き伸ばさない（既定へ倒す）', () => {
    vi.mocked(api.getViewerSettings).mockResolvedValue(buildSettings(true));
    const { result } = renderHook(() => useFitUpscale({ contentId: 1 }));
    expect(result.current.enabled).toBe(false);
  });

  it('保存済みの設定を反映する', async () => {
    vi.mocked(api.getViewerSettings).mockResolvedValue(buildSettings(true));
    const { result } = renderHook(() => useFitUpscale({ contentId: 1 }));
    await waitFor(() => expect(result.current.enabled).toBe(true));
  });

  it('サーバ応答に imageCommon が無くても既定へフォールバックする', async () => {
    const { imageCommon: _omitted, ...withoutImageCommon } = buildSettings(true);
    vi.mocked(api.getViewerSettings).mockResolvedValue(withoutImageCommon as ViewerSettings);
    const { result } = renderHook(() => useFitUpscale({ contentId: 1 }));
    await waitFor(() => expect(api.getViewerSettings).toHaveBeenCalled());
    expect(result.current.enabled).toBe(false);
  });

  it('一時上書きは保存値より優先する', async () => {
    vi.mocked(api.getViewerSettings).mockResolvedValue(buildSettings(false));
    const { result } = renderHook(() => useFitUpscale({ contentId: 1 }));
    await waitFor(() => expect(api.getViewerSettings).toHaveBeenCalled());
    act(() => result.current.setEnabled(true));
    await waitFor(() => expect(result.current.enabled).toBe(true));
    // 保存はしない（この作品を開いている間だけ）
    expect(api.putViewerSettings).not.toHaveBeenCalled();
  });

  it('作品が変わると一時上書きは効かなくなる', async () => {
    vi.mocked(api.getViewerSettings).mockResolvedValue(buildSettings(false));
    const { result, rerender } = renderHook(({ id }) => useFitUpscale({ contentId: id }), {
      initialProps: { id: 1 }
    });
    await waitFor(() => expect(api.getViewerSettings).toHaveBeenCalled());
    act(() => result.current.setEnabled(true));
    await waitFor(() => expect(result.current.enabled).toBe(true));
    rerender({ id: 2 });
    expect(result.current.enabled).toBe(false);
  });
});

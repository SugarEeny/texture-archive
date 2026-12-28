import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useAllViewerSettings } from './useAllViewerSettings';
import { resetViewerSettingsCacheForTest } from '../../utils/viewerSettingsCache';
import { DEFAULT_VIEWER_IMAGE_COMMON } from './imageInterpolation';
import type { ViewerSettings } from '../../types/viewer';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../utils/document/viewerSettings';

const mockSettings: ViewerSettings = {
  manga: {
    pc: { direction: 'rtl', layout: 'spread', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'rtl', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  cg: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  image: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  text: {
    pc: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS },
    sp: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS }
  },
  imageCommon: { interpolation: 'auto', interpolationRules: [], fitUpscale: false }
};

vi.mock('../../services/api', () => ({
  api: {
    getViewerSettings: vi.fn(),
    putViewerSettings: vi.fn()
  }
}));

import { api } from '../../services/api';

describe('useAllViewerSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetViewerSettingsCacheForTest();
    vi.mocked(api.getViewerSettings).mockResolvedValue(mockSettings);
    vi.mocked(api.putViewerSettings).mockImplementation(async (s) => s);
  });

  it('マウント時に getViewerSettings を1回だけ呼び allSettings を返す', async () => {
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(api.getViewerSettings).toHaveBeenCalledTimes(1);
    expect(result.current.allSettings).toEqual(mockSettings);
  });

  it('update(key, surface, partial) は該当 surface のみ差し替えて putViewerSettings を呼ぶ', async () => {
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.update('manga', 'pc', {
        direction: 'ltr',
        layout: 'single',
        imageGap: 8,
        pageMode: 'paged'
      });
    });
    const calledWith = vi.mocked(api.putViewerSettings).mock.calls[0][0];
    expect(calledWith.manga.pc).toEqual({
      direction: 'ltr',
      layout: 'single',
      imageGap: 8,
      pageMode: 'paged'
    });
    // SP は変わらない
    expect(calledWith.manga.sp).toEqual(mockSettings.manga.sp);
    // cg は変わらない
    expect(calledWith.cg).toEqual(mockSettings.cg);
    expect(result.current.allSettings?.manga.pc.imageGap).toBe(8);
    expect(result.current.allSettings?.manga.sp.imageGap).toBe(0);
  });

  it('update の surface=sp は SP のみ更新し PC は保持する', async () => {
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.update('cg', 'sp', {
        direction: 'rtl',
        layout: 'single',
        imageGap: 4,
        pageMode: 'paged'
      });
    });
    const calledWith = vi.mocked(api.putViewerSettings).mock.calls[0][0];
    expect(calledWith.cg.sp).toEqual({
      direction: 'rtl',
      layout: 'single',
      imageGap: 4,
      pageMode: 'paged'
    });
    expect(calledWith.cg.pc).toEqual(mockSettings.cg.pc);
  });

  it('updateAllGap(surface, gap) は全キーの該当 surface の imageGap を揃えて PUT する', async () => {
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.updateAllGap('pc', 12);
    });
    const calledWith = vi.mocked(api.putViewerSettings).mock.calls[0][0];
    expect(calledWith.manga.pc.imageGap).toBe(12);
    expect(calledWith.cg.pc.imageGap).toBe(12);
    expect(calledWith.image.pc.imageGap).toBe(12);
    // SP は変わらない
    expect(calledWith.manga.sp.imageGap).toBe(0);
    expect(calledWith.cg.sp.imageGap).toBe(0);
  });

  it('updateAllGap surface=sp は SP の全タイプを変更し PC は保持する', async () => {
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.updateAllGap('sp', 8);
    });
    const calledWith = vi.mocked(api.putViewerSettings).mock.calls[0][0];
    expect(calledWith.manga.sp.imageGap).toBe(8);
    expect(calledWith.cg.sp.imageGap).toBe(8);
    expect(calledWith.image.sp.imageGap).toBe(8);
    // PC は変わらない
    expect(calledWith.manga.pc.imageGap).toBe(0);
  });

  it('getViewerSettings 失敗時は allSettings が null のまま', async () => {
    vi.mocked(api.getViewerSettings).mockRejectedValue(new Error('fetch error'));
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.allSettings).toBeNull();
  });

  it('imageCommon はサーバ応答の値をそのまま返す', async () => {
    vi.mocked(api.getViewerSettings).mockResolvedValue({
      ...mockSettings,
      imageCommon: {
        interpolation: 'pixelated',
        interpolationRules: [{ tagId: 3, tagTitle: 'ドット絵', interpolation: 'pixelated' }],
        fitUpscale: false
      }
    });
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.imageCommon).toEqual({
      interpolation: 'pixelated',
      interpolationRules: [{ tagId: 3, tagTitle: 'ドット絵', interpolation: 'pixelated' }],
      fitUpscale: false
    });
  });

  it('サーバ応答に imageCommon が無くても出荷時デフォルトへフォールバックする', async () => {
    // 旧ビルドのサーバープロセスが補完前の値を返しても UI が未選択にならないことを守る
    const { imageCommon: _omitted, ...withoutImageCommon } = mockSettings;
    vi.mocked(api.getViewerSettings).mockResolvedValue(withoutImageCommon as ViewerSettings);
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.imageCommon).toEqual(DEFAULT_VIEWER_IMAGE_COMMON);
  });

  it('imageCommon が部分的にしか無くても欠けたフィールドだけ既定で埋める', async () => {
    vi.mocked(api.getViewerSettings).mockResolvedValue({
      ...mockSettings,
      imageCommon: { interpolation: 'pixelated' } as ViewerSettings['imageCommon']
    });
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.imageCommon).toEqual({
      interpolation: 'pixelated',
      interpolationRules: [],
      fitUpscale: false
    });
  });

  it('取得前（allSettings=null）でも imageCommon は既定値を返す', () => {
    const { result } = renderHook(() => useAllViewerSettings());
    expect(result.current.imageCommon).toEqual(DEFAULT_VIEWER_IMAGE_COMMON);
  });

  it('updateImageCommon は imageCommon だけ差し替え他タイプを保持して PUT する', async () => {
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const next = {
      interpolation: 'pixelated' as const,
      interpolationRules: [{ tagId: 7, tagTitle: 'ピクセル', interpolation: 'pixelated' as const }],
      fitUpscale: false
    };
    await act(async () => {
      await result.current.updateImageCommon(next);
    });
    const calledWith = vi.mocked(api.putViewerSettings).mock.calls[0][0];
    expect(calledWith.imageCommon).toEqual(next);
    // 全体 PUT なので他設定を吹き飛ばさないこと
    expect(calledWith.manga).toEqual(mockSettings.manga);
    expect(calledWith.cg).toEqual(mockSettings.cg);
    expect(calledWith.image).toEqual(mockSettings.image);
    expect(calledWith.text).toEqual(mockSettings.text);
    expect(result.current.imageCommon).toEqual(next);
  });

  it('updateImageCommon は取得前（allSettings=null）では PUT しない', async () => {
    vi.mocked(api.getViewerSettings).mockRejectedValue(new Error('fetch error'));
    const { result } = renderHook(() => useAllViewerSettings());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.updateImageCommon(DEFAULT_VIEWER_IMAGE_COMMON);
    });
    expect(api.putViewerSettings).not.toHaveBeenCalled();
  });
});

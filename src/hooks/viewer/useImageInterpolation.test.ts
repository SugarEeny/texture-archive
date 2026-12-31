import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useImageInterpolation } from './useImageInterpolation';
import { resetViewerSettingsCacheForTest } from '../../utils/viewerSettingsCache';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../utils/document/viewerSettings';
import type { ViewerSettings, ViewerImageCommonSettings } from '../../types/viewer';
import type { InterpolationTag } from './imageInterpolation';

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

const buildSettings = (imageCommon: ViewerImageCommonSettings): ViewerSettings => ({
  manga: { pc: surface, sp: surface },
  cg: { pc: surface, sp: surface },
  image: { pc: surface, sp: surface },
  text: {
    pc: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS },
    sp: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS }
  },
  imageCommon
});

const PIXEL_RULE = { tagId: 7, tagTitle: 'ピクセルアート', interpolation: 'pixelated' as const };
const pixelTag: InterpolationTag = { id: 7, name: 'ピクセルアート' };
const otherTag: InterpolationTag = { id: 1, name: 'マンガ' };

beforeEach(() => {
  vi.clearAllMocks();
  resetViewerSettingsCacheForTest();
});

const mockSettings = (imageCommon: Partial<ViewerImageCommonSettings> = {}) => {
  vi.mocked(api.getViewerSettings).mockResolvedValue(
    buildSettings({
      interpolation: 'auto',
      interpolationRules: [],
      fitUpscale: false,
      ...imageCommon
    })
  );
};

describe('useImageInterpolation', () => {
  it('取得前は既定（滑らか）で描く', () => {
    mockSettings();
    const { result } = renderHook(() => useImageInterpolation({ contentId: 1, tags: [] }));
    expect(result.current.mode).toBe('auto');
    expect(result.current.ruleTagLabel).toBeNull();
  });

  it('ルールに一致しなければ保存済みの既定値を使う', async () => {
    mockSettings({ interpolation: 'pixelated' });
    const { result } = renderHook(() => useImageInterpolation({ contentId: 1, tags: [otherTag] }));
    await waitFor(() => expect(result.current.mode).toBe('pixelated'));
    expect(result.current.ruleTagLabel).toBeNull();
  });

  it('タグルールに一致するとルールの補間になり、タグ名を返す', async () => {
    mockSettings({ interpolationRules: [PIXEL_RULE] });
    const { result } = renderHook(() =>
      useImageInterpolation({ contentId: 1, tags: [otherTag, pixelTag] })
    );
    await waitFor(() => expect(result.current.mode).toBe('pixelated'));
    expect(result.current.ruleTagLabel).toBe('ピクセルアート');
  });

  it('ルールの出どころは、同名のタグがほかに無ければタグ名だけにする', async () => {
    mockSettings({ interpolationRules: [{ ...PIXEL_RULE, tagId: 9 }] });
    const nested: InterpolationTag = { id: 9, name: 'ドット絵', primaryParentTitle: '技法' };
    const { result } = renderHook(() => useImageInterpolation({ contentId: 1, tags: [nested] }));
    await waitFor(() => expect(result.current.ruleTagLabel).toBe('ドット絵'));
  });

  it('サーバ応答に imageCommon が無くても既定へフォールバックする', async () => {
    // 旧ビルドのサーバープロセスが補完前の値を返しても壊れないこと
    const { imageCommon: _omitted, ...withoutImageCommon } = buildSettings({
      interpolation: 'auto',
      interpolationRules: [],
      fitUpscale: false
    });
    vi.mocked(api.getViewerSettings).mockResolvedValue(withoutImageCommon as ViewerSettings);
    const { result } = renderHook(() => useImageInterpolation({ contentId: 1, tags: [pixelTag] }));
    await waitFor(() => expect(api.getViewerSettings).toHaveBeenCalled());
    expect(result.current.mode).toBe('auto');
  });

  describe('一時上書き', () => {
    it('setMode はルールより優先されるが保存はしない', async () => {
      mockSettings({ interpolationRules: [PIXEL_RULE] });
      const { result } = renderHook(() =>
        useImageInterpolation({ contentId: 1, tags: [pixelTag] })
      );
      await waitFor(() => expect(result.current.mode).toBe('pixelated'));

      act(() => result.current.setMode('auto'));
      expect(result.current.mode).toBe('auto');
      expect(api.putViewerSettings).not.toHaveBeenCalled();
    });

    it('上書き中はルール適用中の表示を出さない（実際に効いていないため）', async () => {
      mockSettings({ interpolationRules: [PIXEL_RULE] });
      const { result } = renderHook(() =>
        useImageInterpolation({ contentId: 1, tags: [pixelTag] })
      );
      await waitFor(() => expect(result.current.ruleTagLabel).toBe('ピクセルアート'));
      act(() => result.current.setMode('auto'));
      expect(result.current.ruleTagLabel).toBeNull();
    });

    it('ルールが無い作品でも一時上書きできる', async () => {
      mockSettings();
      const { result } = renderHook(() => useImageInterpolation({ contentId: 1, tags: [] }));
      await waitFor(() => expect(result.current.mode).toBe('auto'));
      act(() => result.current.setMode('pixelated'));
      expect(result.current.mode).toBe('pixelated');
      expect(api.putViewerSettings).not.toHaveBeenCalled();
    });

    it('別の作品へ移ると一時上書きは破棄される', async () => {
      mockSettings({ interpolation: 'auto', interpolationRules: [] });
      const { result, rerender } = renderHook(
        ({ contentId }: { contentId: number }) => useImageInterpolation({ contentId, tags: [] }),
        { initialProps: { contentId: 1 } }
      );
      await waitFor(() => expect(result.current.mode).toBe('auto'));
      act(() => result.current.setMode('pixelated'));
      expect(result.current.mode).toBe('pixelated');

      rerender({ contentId: 2 });
      expect(result.current.mode).toBe('auto');
    });

    // 設定画面での保存や allTags の再取得で再レンダーが走っても、
    // ユーザーがビューア内で選んだ値を保存値で踏まないこと
    it('同じ作品を見ている限り、再レンダーでは上書きが消えない', async () => {
      mockSettings({ interpolationRules: [PIXEL_RULE] });
      const { result, rerender } = renderHook(
        ({ tags }: { tags: InterpolationTag[] }) => useImageInterpolation({ contentId: 1, tags }),
        { initialProps: { tags: [pixelTag] } }
      );
      await waitFor(() => expect(result.current.mode).toBe('pixelated'));
      act(() => result.current.setMode('auto'));

      rerender({ tags: [pixelTag] });
      expect(result.current.mode).toBe('auto');
    });
  });

  it('画像へ渡す callback ref を返す', () => {
    mockSettings();
    const { result } = renderHook(() => useImageInterpolation({ contentId: 1, tags: [] }));
    expect(typeof result.current.imgRef).toBe('function');
  });
});

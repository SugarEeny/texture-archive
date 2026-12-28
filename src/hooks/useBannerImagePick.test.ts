import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useBannerImagePick } from './useBannerImagePick';
import { BANNER_MAX_BYTES } from '@/utils/bannerImage';

const INITIAL_URL = '/api/media/subscription-plans/3/banner?v=banner-0123456789ab.png';

function png(name = 'new.png'): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });
}

let urlCounter = 0;

beforeEach(() => {
  urlCounter = 0;
  // setup.ts は常に同じ URL を返すので、選び直しを区別できるよう連番にする
  vi.mocked(URL.createObjectURL).mockReset();
  vi.mocked(URL.createObjectURL).mockImplementation(() => `blob:preview-${++urlCounter}`);
  vi.mocked(URL.revokeObjectURL).mockReset();
});

describe('useBannerImagePick', () => {
  it('初期 URL が無ければ空で始まり、未変更なので送信内容を持たない', () => {
    const { result } = renderHook(() => useBannerImagePick(null));
    expect(result.current.displayUrl).toBeNull();
    expect(result.current.fileName).toBeNull();
    expect(result.current.isDirty).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.submitBanner).toBeUndefined();
  });

  it('登録済みの画像は初期 URL を表示し、ファイル名は持たない（実名は保存していない）', () => {
    const { result } = renderHook(() => useBannerImagePick(INITIAL_URL));
    expect(result.current.displayUrl).toBe(INITIAL_URL);
    expect(result.current.fileName).toBeNull();
    expect(result.current.isDirty).toBe(false);
    // サーバは未指定なら既存のバナーに触らない
    expect(result.current.submitBanner).toBeUndefined();
  });

  describe('select', () => {
    it('正しいファイルを選ぶと object URL でプレビューし、dirty になり set を返す', () => {
      const file = png();
      const { result } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(file));
      expect(result.current.displayUrl).toBe('blob:preview-1');
      expect(result.current.fileName).toBe('new.png');
      expect(result.current.isDirty).toBe(true);
      expect(result.current.error).toBeNull();
      expect(result.current.submitBanner).toEqual({ kind: 'set', file });
    });

    it('登録済みの画像があっても、選んだ画像で差し替える', () => {
      const file = png();
      const { result } = renderHook(() => useBannerImagePick(INITIAL_URL));
      act(() => result.current.select(file));
      expect(result.current.displayUrl).toBe('blob:preview-1');
      expect(result.current.submitBanner).toEqual({ kind: 'set', file });
    });

    it('SVG は error を立て、状態は変えない（dirty にならない）', () => {
      const { result } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' })));
      expect(result.current.error).toBe('SVG は使えません（png / webp / jpeg / gif）');
      expect(result.current.isDirty).toBe(false);
      expect(result.current.displayUrl).toBeNull();
      expect(result.current.submitBanner).toBeUndefined();
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });

    it('上限を超えるファイルも error になる', () => {
      const big = png('big.png');
      Object.defineProperty(big, 'size', { value: BANNER_MAX_BYTES + 1 });
      const { result } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(big));
      expect(result.current.error).toBe('ファイルが大きすぎます（上限 50MB）');
      expect(result.current.isDirty).toBe(false);
    });

    it('選択済みの状態で NG のファイルを選んでも、直前の選択は残る', () => {
      const file = png();
      const { result } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(file));
      act(() => result.current.select(new File(['x'], 'a.heic', { type: 'image/heic' })));
      expect(result.current.error).toBe('対応していない画像形式です（png / webp / jpeg / gif）');
      expect(result.current.displayUrl).toBe('blob:preview-1');
      expect(result.current.submitBanner).toEqual({ kind: 'set', file });
    });

    it('次に正しいファイルを選べば error は消える', () => {
      const { result } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(new File(['x'], 'a.heic', { type: 'image/heic' })));
      expect(result.current.error).not.toBeNull();
      act(() => result.current.select(png()));
      expect(result.current.error).toBeNull();
    });
  });

  describe('clear', () => {
    it('登録済みの画像をクリアすると、表示は空になり clear を返す', () => {
      const { result } = renderHook(() => useBannerImagePick(INITIAL_URL));
      act(() => result.current.clear());
      expect(result.current.displayUrl).toBeNull();
      expect(result.current.fileName).toBeNull();
      expect(result.current.isDirty).toBe(true);
      expect(result.current.submitBanner).toEqual({ kind: 'clear' });
    });

    it('新しく選んだだけの画像をクリアすると（初期が空なら）変更なしに戻る', () => {
      const { result } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(png()));
      act(() => result.current.clear());
      expect(result.current.displayUrl).toBeNull();
      expect(result.current.isDirty).toBe(false);
      expect(result.current.submitBanner).toBeUndefined();
    });

    it('登録済みの画像を差し替えかけてからクリアしたら、登録済みを外す（clear）', () => {
      const { result } = renderHook(() => useBannerImagePick(INITIAL_URL));
      act(() => result.current.select(png()));
      act(() => result.current.clear());
      expect(result.current.displayUrl).toBeNull();
      expect(result.current.submitBanner).toEqual({ kind: 'clear' });
    });

    it('クリアした後に選び直すと set になる', () => {
      const file = png();
      const { result } = renderHook(() => useBannerImagePick(INITIAL_URL));
      act(() => result.current.clear());
      act(() => result.current.select(file));
      expect(result.current.submitBanner).toEqual({ kind: 'set', file });
    });

    it('クリアすると error も消える', () => {
      const { result } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(new File(['x'], 'a.heic', { type: 'image/heic' })));
      act(() => result.current.clear());
      expect(result.current.error).toBeNull();
    });
  });

  describe('reset', () => {
    it('選択とクリアを初期状態（登録済みの画像）へ戻す', () => {
      const { result } = renderHook(() => useBannerImagePick(INITIAL_URL));
      act(() => result.current.select(png()));
      act(() => result.current.reset());
      expect(result.current.displayUrl).toBe(INITIAL_URL);
      expect(result.current.fileName).toBeNull();
      expect(result.current.isDirty).toBe(false);
      expect(result.current.submitBanner).toBeUndefined();

      act(() => result.current.clear());
      act(() => result.current.reset());
      expect(result.current.displayUrl).toBe(INITIAL_URL);
      expect(result.current.isDirty).toBe(false);
    });

    it('error も消し、初期が空なら空へ戻す', () => {
      const { result } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(png()));
      act(() => result.current.select(new File(['x'], 'a.heic', { type: 'image/heic' })));
      act(() => result.current.reset());
      expect(result.current.error).toBeNull();
      expect(result.current.displayUrl).toBeNull();
      expect(result.current.isDirty).toBe(false);
    });
  });

  it('初期 URL はマウント時に確定する（後から props が変わっても dirty の基準は動かない）', () => {
    const { result, rerender } = renderHook(({ url }) => useBannerImagePick(url), {
      initialProps: { url: INITIAL_URL as string | null }
    });
    rerender({ url: null });
    expect(result.current.displayUrl).toBe(INITIAL_URL);
    expect(result.current.isDirty).toBe(false);
  });

  describe('object URL の後始末', () => {
    it('選び直すと古い object URL を revoke する', () => {
      const { result } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(png('a.png')));
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();

      act(() => result.current.select(png('b.png')));
      expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview-1');
      expect(result.current.displayUrl).toBe('blob:preview-2');
    });

    it('クリア・リセットでも revoke する', () => {
      const { result } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(png()));
      act(() => result.current.clear());
      expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview-1');

      act(() => result.current.select(png()));
      act(() => result.current.reset());
      expect(URL.revokeObjectURL).toHaveBeenLastCalledWith('blob:preview-2');
    });

    it('アンマウントで最後の object URL を revoke する', () => {
      const { result, unmount } = renderHook(() => useBannerImagePick(null));
      act(() => result.current.select(png()));
      unmount();
      expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview-1');
    });

    it('何も選んでいなければ revoke しない', () => {
      const { unmount } = renderHook(() => useBannerImagePick(INITIAL_URL));
      unmount();
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    });
  });
});

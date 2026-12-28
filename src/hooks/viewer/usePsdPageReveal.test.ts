import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePsdPageReveal } from './usePsdPageReveal';

describe('usePsdPageReveal', () => {
  it('初期状態では psdPages の全ページが hidden', () => {
    const { result } = renderHook(() => usePsdPageReveal(1, new Set([2, 5])));
    expect(result.current.hidden).toEqual(new Set([2, 5]));
    expect(result.current.hiddenCount).toBe(2);
    expect(result.current.isHidden(2)).toBe(true);
    expect(result.current.isHidden(5)).toBe(true);
  });

  it('psdPages に含まれないページは isHidden が false', () => {
    const { result } = renderHook(() => usePsdPageReveal(1, new Set([2])));
    expect(result.current.isHidden(99)).toBe(false);
  });

  it('reveal(page) はそのページだけ hidden から外す', () => {
    const { result } = renderHook(() => usePsdPageReveal(1, new Set([2, 5])));
    act(() => result.current.reveal(2));
    expect(result.current.isHidden(2)).toBe(false);
    expect(result.current.isHidden(5)).toBe(true);
    expect(result.current.hiddenCount).toBe(1);
  });

  it('contentId が変わると reveal 済みの状態を引き継がない（全ページが再び hidden）', () => {
    const { result, rerender } = renderHook(
      ({ contentId, psdPages }) => usePsdPageReveal(contentId, psdPages),
      { initialProps: { contentId: 1, psdPages: new Set([2]) } }
    );
    act(() => result.current.reveal(2));
    expect(result.current.isHidden(2)).toBe(false);

    rerender({ contentId: 2, psdPages: new Set([2]) });
    expect(result.current.isHidden(2)).toBe(true);
    expect(result.current.hiddenCount).toBe(1);
  });

  it('同じ contentId のままなら reveal 済みの状態が維持される', () => {
    const { result, rerender } = renderHook(
      ({ contentId, psdPages }) => usePsdPageReveal(contentId, psdPages),
      { initialProps: { contentId: 1, psdPages: new Set([2, 5]) } }
    );
    act(() => result.current.reveal(2));

    rerender({ contentId: 1, psdPages: new Set([2, 5]) });
    expect(result.current.isHidden(2)).toBe(false);
    expect(result.current.isHidden(5)).toBe(true);
  });

  // 呼び出し側（orchestrator）で不要な再計算・再描画を避けるための要件
  it('変化の無い再描画では hidden の参照を保つ', () => {
    const psdPages = new Set([2, 5]);
    const { result, rerender } = renderHook(
      ({ n }: { n: number }) => {
        // n は hidden とは無関係な props。無関係な再描画をシミュレートする
        void n;
        return usePsdPageReveal(1, psdPages);
      },
      { initialProps: { n: 0 } }
    );

    const firstHidden = result.current.hidden;
    rerender({ n: 1 });
    expect(result.current.hidden).toBe(firstHidden);
  });

  it('既に reveal 済みのページへ reveal を呼んでも hidden の参照は変わらない', () => {
    const { result } = renderHook(() => usePsdPageReveal(1, new Set([2, 5])));
    act(() => result.current.reveal(2));
    const afterFirstReveal = result.current.hidden;

    act(() => result.current.reveal(2));
    expect(result.current.hidden).toBe(afterFirstReveal);
  });

  describe('alwaysShow（「PSD ファイルを常に表示する」設定）', () => {
    it('alwaysShow=true なら reveal していなくても hidden は空', () => {
      const { result } = renderHook(() => usePsdPageReveal(1, new Set([2, 5]), true));
      expect(result.current.hidden.size).toBe(0);
      expect(result.current.hiddenCount).toBe(0);
      expect(result.current.isHidden(2)).toBe(false);
      expect(result.current.isHidden(5)).toBe(false);
    });

    it('alwaysShow を省略すると従来どおり（false 相当）', () => {
      const { result } = renderHook(() => usePsdPageReveal(1, new Set([2])));
      expect(result.current.isHidden(2)).toBe(true);
    });

    it('alwaysShow を false→true へ切り替えると、開き直さずに hidden が空になる', () => {
      const { result, rerender } = renderHook(
        ({ alwaysShow }) => usePsdPageReveal(1, new Set([2, 5]), alwaysShow),
        { initialProps: { alwaysShow: false } }
      );
      expect(result.current.isHidden(2)).toBe(true);

      rerender({ alwaysShow: true });
      expect(result.current.hidden.size).toBe(0);
      expect(result.current.isHidden(2)).toBe(false);
      expect(result.current.isHidden(5)).toBe(false);
    });

    it('alwaysShow を true→false へ切り替えると、reveal していないページは再び hidden になる', () => {
      const { result, rerender } = renderHook(
        ({ alwaysShow }) => usePsdPageReveal(1, new Set([2, 5]), alwaysShow),
        { initialProps: { alwaysShow: true } }
      );
      expect(result.current.hidden.size).toBe(0);

      rerender({ alwaysShow: false });
      expect(result.current.isHidden(2)).toBe(true);
      expect(result.current.isHidden(5)).toBe(true);
    });
  });
});

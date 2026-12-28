import { renderHook, act } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { useRotateFullscreen } from './useRotateFullscreen';

describe('useRotateFullscreen', () => {
  it('初期状態: rotated=false, rotation=0, surfaceStyle=undefined', () => {
    const { result } = renderHook(() => useRotateFullscreen({ suspend: false }));
    expect(result.current.rotated).toBe(false);
    expect(result.current.rotation).toBe(0);
    expect(result.current.surfaceStyle).toBeUndefined();
  });

  it('toggle() で rotated が true になり rotation=90・surfaceStyle が設定される', () => {
    const { result } = renderHook(() => useRotateFullscreen({ suspend: false }));
    act(() => result.current.toggle());
    expect(result.current.rotated).toBe(true);
    expect(result.current.rotation).toBe(90);
    expect(result.current.surfaceStyle).toBeDefined();
    // transform は translateX(100vw) rotate(90deg) を含む
    expect(result.current.surfaceStyle?.transform).toContain('rotate(90deg)');
    expect(result.current.surfaceStyle?.width).toBe('var(--app-height)');
    expect(result.current.surfaceStyle?.height).toBe('100vw');
  });

  it('toggle() を 2 回押すと rotated が false に戻る', () => {
    const { result } = renderHook(() => useRotateFullscreen({ suspend: false }));
    act(() => result.current.toggle());
    act(() => result.current.toggle());
    expect(result.current.rotated).toBe(false);
    expect(result.current.surfaceStyle).toBeUndefined();
  });

  it('suspend=true になると rotated が false に戻る（キーボードモーダル対応）', () => {
    const { result, rerender } = renderHook(({ suspend }) => useRotateFullscreen({ suspend }), {
      initialProps: { suspend: false }
    });
    // 回転させる
    act(() => result.current.toggle());
    expect(result.current.rotated).toBe(true);

    // キーボードモーダルを開く
    rerender({ suspend: true });
    expect(result.current.rotated).toBe(false);
    expect(result.current.surfaceStyle).toBeUndefined();
  });

  // 回転はユーザーの意図として持ち、suspend はそれを覆い隠すだけ（モーダルを閉じたら横に戻る）
  it('suspend が false に戻ると rotated が復帰する（モーダルを閉じたら横に戻る）', () => {
    const { result, rerender } = renderHook(({ suspend }) => useRotateFullscreen({ suspend }), {
      initialProps: { suspend: false }
    });
    act(() => result.current.toggle());
    rerender({ suspend: true }); // 回転解除
    expect(result.current.rotated).toBe(false);
    rerender({ suspend: false }); // モーダル閉じ
    expect(result.current.rotated).toBe(true);
    expect(result.current.rotation).toBe(90);
    expect(result.current.surfaceStyle).toBeDefined();
  });

  it('suspend 中に toggle で意図を解除すると、suspend が明けても回転しない', () => {
    const { result, rerender } = renderHook(({ suspend }) => useRotateFullscreen({ suspend }), {
      initialProps: { suspend: false }
    });
    act(() => result.current.toggle());
    rerender({ suspend: true });
    act(() => result.current.toggle()); // 横 → 縦の意図
    rerender({ suspend: false });
    expect(result.current.rotated).toBe(false);
  });

  it('rotated=false のまま suspend が変化しても状態は変わらない', () => {
    const { result, rerender } = renderHook(({ suspend }) => useRotateFullscreen({ suspend }), {
      initialProps: { suspend: false }
    });
    rerender({ suspend: true });
    expect(result.current.rotated).toBe(false); // 元々縦なので何も変化しない
  });
});

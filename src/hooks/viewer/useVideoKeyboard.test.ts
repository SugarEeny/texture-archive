/**
 * useVideoKeyboard のテスト。
 * enabled フラグによるハンドラ有効/無効切替と、入力要素フォーカス中の無効化を検証する。
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useVideoKeyboard } from './useVideoKeyboard';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useVideoKeyboard: enabled フラグ', () => {
  it('enabled=true のとき Escape で close が呼ばれる', () => {
    const close = vi.fn();
    renderHook(() => useVideoKeyboard({ close }, true));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('enabled=false のとき Escape で close が呼ばれない', () => {
    const close = vi.fn();
    renderHook(() => useVideoKeyboard({ close }, false));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(close).not.toHaveBeenCalled();
  });

  it('enabled が true → false に変わるとハンドラが無効になる', () => {
    const close = vi.fn();
    const { rerender } = renderHook(({ enabled }) => useVideoKeyboard({ close }, enabled), {
      initialProps: { enabled: true }
    });
    rerender({ enabled: false });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(close).not.toHaveBeenCalled();
  });

  it('enabled が false → true に変わるとハンドラが有効になる', () => {
    const close = vi.fn();
    const { rerender } = renderHook(({ enabled }) => useVideoKeyboard({ close }, enabled), {
      initialProps: { enabled: false }
    });
    rerender({ enabled: true });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('useVideoKeyboard: 入力要素フォーカス中は無効', () => {
  it('input 要素からの keydown では enabled=true でもハンドラが呼ばれない', () => {
    const close = vi.fn();
    renderHook(() => useVideoKeyboard({ close }, true));

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.body.removeChild(input);

    expect(close).not.toHaveBeenCalled();
  });

  it('textarea 要素からの keydown では enabled=true でもハンドラが呼ばれない', () => {
    const close = vi.fn();
    renderHook(() => useVideoKeyboard({ close }, true));

    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.body.removeChild(textarea);

    expect(close).not.toHaveBeenCalled();
  });

  it('role=slider（シークバー thumb）からの keydown ではハンドラが呼ばれない（二重シーク防止）', () => {
    const seekFwd = vi.fn();
    renderHook(() => useVideoKeyboard({ 'seek-fwd': seekFwd }, true));

    const thumb = document.createElement('span');
    thumb.setAttribute('role', 'slider');
    document.body.appendChild(thumb);
    thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    document.body.removeChild(thumb);

    expect(seekFwd).not.toHaveBeenCalled();
  });
});

describe('useVideoKeyboard: ダイアログ表示中は無効', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('ダイアログの中で押した Escape では close も play も呼ばれない（シートとビューアーが同時に閉じない）', () => {
    const close = vi.fn();
    const togglePlay = vi.fn();
    renderHook(() => useVideoKeyboard({ close, 'toggle-play': togglePlay }, true));
    document.body.innerHTML = '<div role="dialog"><button id="b">x</button></div>';
    const button = document.getElementById('b')!;
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    button.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(close).not.toHaveBeenCalled();
    expect(togglePlay).not.toHaveBeenCalled();
  });
});

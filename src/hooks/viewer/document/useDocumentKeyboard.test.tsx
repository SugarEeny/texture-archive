import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useDocumentKeyboard } from './useDocumentKeyboard';

function press(key: string, target?: EventTarget) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true });
  if (target) Object.defineProperty(event, 'target', { value: target });
  window.dispatchEvent(event);
}

function setup(writingMode: 'horizontal' | 'vertical', enabled = true, scrollMode = false) {
  const handlers = {
    next: vi.fn(),
    prev: vi.fn(),
    toggleBar: vi.fn(),
    close: vi.fn(),
    scrollByReading: vi.fn()
  };
  renderHook(() => useDocumentKeyboard({ writingMode, enabled, scrollMode, ...handlers }));
  return handlers;
}

describe('useDocumentKeyboard', () => {
  it('横書き: → / Space で次ページ、← で前ページ', () => {
    const h = setup('horizontal');
    press('ArrowRight');
    press(' ');
    press('ArrowLeft');
    expect(h.next).toHaveBeenCalledTimes(2);
    expect(h.prev).toHaveBeenCalledTimes(1);
  });

  it('縦書き: ← で次ページ、→ で前ページ（右→左送り）', () => {
    const h = setup('vertical');
    press('ArrowLeft');
    press('ArrowRight');
    expect(h.next).toHaveBeenCalledTimes(1);
    expect(h.prev).toHaveBeenCalledTimes(1);
  });

  it('Enter でバー切替、Escape で close', () => {
    const h = setup('horizontal');
    press('Enter');
    press('Escape');
    expect(h.toggleBar).toHaveBeenCalledTimes(1);
    expect(h.close).toHaveBeenCalledTimes(1);
  });

  it('enabled=false では何も発火しない', () => {
    const h = setup('horizontal', false);
    press('ArrowRight');
    expect(h.next).not.toHaveBeenCalled();
  });

  it('入力要素にフォーカス中は無視する（グローバルハンドラ二重発火対策）', () => {
    const h = setup('horizontal');
    press('ArrowRight', document.createElement('input'));
    expect(h.next).not.toHaveBeenCalled();
  });

  describe('スクロールモード', () => {
    it('↓ / ↑ で小刻みにスクロールする（ページ送りは呼ばない）', () => {
      const h = setup('horizontal', true, true);
      press('ArrowDown');
      expect(h.scrollByReading).toHaveBeenCalledWith(64);
      press('ArrowUp');
      expect(h.scrollByReading).toHaveBeenCalledWith(-64);
      expect(h.next).not.toHaveBeenCalled();
      expect(h.prev).not.toHaveBeenCalled();
    });

    it('Space / PageDown は1画面送り（next）のまま', () => {
      const h = setup('horizontal', true, true);
      press(' ');
      press('PageDown');
      expect(h.next).toHaveBeenCalledTimes(2);
    });

    it('縦書きの ↓ も読み進み方向（左）へスクロールする', () => {
      const h = setup('vertical', true, true);
      press('ArrowDown');
      expect(h.scrollByReading).toHaveBeenCalledWith(64);
    });
  });

  // 購読安定化: orchestrator の next/prev は毎レンダー新規アローのため、
  // ハンドラの identity 変化で window keydown リスナーが貼り直されないことを保証する
  describe('購読の安定化', () => {
    it('next の identity が変わる rerender でリスナーを貼り直さない', () => {
      const addSpy = vi.spyOn(window, 'addEventListener');
      const { rerender } = renderHook(
        ({ next }: { next: () => void }) =>
          useDocumentKeyboard({
            writingMode: 'horizontal',
            enabled: true,
            next,
            prev: vi.fn(),
            toggleBar: vi.fn(),
            close: vi.fn()
          }),
        { initialProps: { next: vi.fn() } }
      );
      const initialCount = addSpy.mock.calls.filter(([type]) => type === 'keydown').length;
      rerender({ next: vi.fn() });
      const afterCount = addSpy.mock.calls.filter(([type]) => type === 'keydown').length;
      expect(initialCount).toBe(1);
      expect(afterCount).toBe(initialCount);
      addSpy.mockRestore();
    });

    it('rerender 後のイベントでは最新の next が呼ばれる（stale closure にならない）', () => {
      const first = vi.fn();
      const second = vi.fn();
      const { rerender } = renderHook(
        ({ next }: { next: () => void }) =>
          useDocumentKeyboard({
            writingMode: 'horizontal',
            enabled: true,
            next,
            prev: vi.fn(),
            toggleBar: vi.fn(),
            close: vi.fn()
          }),
        { initialProps: { next: first } }
      );
      rerender({ next: second });
      press('ArrowRight');
      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledTimes(1);
    });
  });

  it('ページ送りモードでは ↓ / ↑ を無視する', () => {
    const h = setup('horizontal');
    press('ArrowDown');
    press('ArrowUp');
    expect(h.scrollByReading).not.toHaveBeenCalled();
  });

  it('ダイアログの中で押した Escape / Space は無視する', () => {
    const h = setup('horizontal');
    document.body.innerHTML = '<div role="dialog"><button id="b">x</button></div>';
    const button = document.getElementById('b')!;
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    button.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    document.body.innerHTML = '';
    expect(h.close).not.toHaveBeenCalled();
    expect(h.next).not.toHaveBeenCalled();
  });
});

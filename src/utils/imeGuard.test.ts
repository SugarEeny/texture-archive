import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { isImeKeyEvent, resetImeGuardForTest } from './imeGuard';

function fireComposition(type: 'compositionstart' | 'compositionend'): void {
  document.dispatchEvent(new CompositionEvent(type, { bubbles: true }));
}

function enter(init: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...init });
}

beforeEach(() => {
  resetImeGuardForTest();
});

describe('isImeKeyEvent', () => {
  // Safari は compositionend を先に配ってから isComposing=false の keydown を配るため、
  // isComposing だけを見ると変換確定の Enter が「ただの Enter」として素通りする
  it('Safari: compositionend 直後の isComposing=false な Enter を IME 由来とみなす', () => {
    fireComposition('compositionstart');
    fireComposition('compositionend');
    expect(isImeKeyEvent(enter())).toBe(true);
  });

  // Chrome/Firefox は確定 Enter を keyCode 229 で配る環境がある
  it('keyCode 229 のキーを IME 由来とみなす', () => {
    expect(isImeKeyEvent(enter({ keyCode: 229 }))).toBe(true);
  });

  it('変換中（compositionstart 後）のキーを IME 由来とみなす', () => {
    fireComposition('compositionstart');
    expect(isImeKeyEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))).toBe(true);
  });

  it('isComposing=true のキーを IME 由来とみなす', () => {
    expect(isImeKeyEvent(enter({ isComposing: true }))).toBe(true);
  });

  it('IME と無関係な Enter は false', () => {
    expect(isImeKeyEvent(enter())).toBe(false);
  });

  it('compositionend から時間窓を超えた Enter は false（確定後の2回目は通す）', () => {
    fireComposition('compositionstart');
    fireComposition('compositionend');
    const now = performance.now();
    const spy = vi.spyOn(performance, 'now').mockReturnValue(now + 1000);
    try {
      expect(isImeKeyEvent(enter())).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('React 合成イベント（nativeEvent 経由）でも判定できる', () => {
    const native = enter({ isComposing: true });
    expect(isImeKeyEvent({ nativeEvent: native } as unknown as ReactKeyboardEvent)).toBe(true);
  });
});

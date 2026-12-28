import { describe, it, expect, afterEach } from 'vitest';
import { isDialogKeyEvent } from './dialogKeyGuard';

afterEach(() => {
  document.body.innerHTML = '';
});

function keydownOn(target: EventTarget, key = 'Escape'): KeyboardEvent {
  let captured: KeyboardEvent | null = null;
  const grab = (e: Event) => {
    captured = e as KeyboardEvent;
  };
  window.addEventListener('keydown', grab);
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  window.removeEventListener('keydown', grab);
  return captured!;
}

describe('isDialogKeyEvent', () => {
  it('ダイアログが無ければ false', () => {
    expect(isDialogKeyEvent(keydownOn(document.body))).toBe(false);
  });

  it('role=dialog の中で押されたキーは true', () => {
    document.body.innerHTML = '<div role="dialog"><button id="b">x</button></div>';
    expect(isDialogKeyEvent(keydownOn(document.getElementById('b')!))).toBe(true);
  });

  it('role=alertdialog の中も true', () => {
    document.body.innerHTML = '<div role="alertdialog"><button id="b">x</button></div>';
    expect(isDialogKeyEvent(keydownOn(document.getElementById('b')!))).toBe(true);
  });

  it('フォーカスが外（body）にあってもダイアログが開いていれば true', () => {
    document.body.innerHTML = '<div role="dialog"></div>';
    expect(isDialogKeyEvent(keydownOn(document.body))).toBe(true);
  });

  it('押した直後にダイアログが DOM から外れても、中で押されたキーは true', () => {
    document.body.innerHTML = '<div role="dialog" id="d"><button id="b">x</button></div>';
    const button = document.getElementById('b')!;
    let result: boolean | null = null;
    const listen = (e: KeyboardEvent) => {
      result = isDialogKeyEvent(e);
    };
    // Radix は document capture で閉じ、React の反映は window の bubble より先に走ることがある
    document.addEventListener('keydown', () => document.getElementById('d')!.remove(), {
      capture: true
    });
    window.addEventListener('keydown', listen);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    window.removeEventListener('keydown', listen);
    expect(result).toBe(true);
  });

  it('window へ直接送られたキーでもダイアログが無ければ false', () => {
    expect(isDialogKeyEvent(keydownOn(window))).toBe(false);
  });
});

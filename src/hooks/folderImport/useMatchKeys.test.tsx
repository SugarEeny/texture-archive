import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { resetImeGuardForTest } from '../../utils/imeGuard';
import { useMatchKeys, type MatchKeyHandlers } from './useMatchKeys';

function setup({ enabled = true, dialog = false, inDialog = false } = {}) {
  const handlers: MatchKeyHandlers = {
    onMove: vi.fn(),
    onChoose: vi.fn(),
    onConfirm: vi.fn(),
    onRegisterNew: vi.fn(),
    onSkip: vi.fn(),
    onEdit: vi.fn()
  };
  function Host() {
    useMatchKeys(enabled, handlers, { inDialog });
    return (
      <>
        <input aria-label='検索' />
        <button type='button'>確定</button>
        <button type='button' role='radio' aria-checked>
          本体
        </button>
        {dialog && <div role='dialog' />}
      </>
    );
  }
  render(<Host />);
  const calls = () => Object.values(handlers).flatMap((fn) => vi.mocked(fn).mock.calls).length;
  return { ...handlers, calls };
}
const press = (key: string, target: Element = document.body, init = {}) =>
  fireEvent.keyDown(target, { key, ...init });

beforeEach(() => resetImeGuardForTest());

describe('useMatchKeys', () => {
  it('↑↓・数字・Enter・N・S・E を受ける', () => {
    const h = setup();
    for (const key of ['ArrowDown', 'ArrowUp', '2', 'Enter', 'n', 'S', 'e']) press(key);
    expect(vi.mocked(h.onMove).mock.calls).toEqual([[1], [-1]]);
    expect(h.onChoose).toHaveBeenCalledWith(1);
    expect(h.onConfirm).toHaveBeenCalledTimes(1);
    expect(h.onRegisterNew).toHaveBeenCalledTimes(1);
    expect(h.onSkip).toHaveBeenCalledTimes(1);
    expect(h.onEdit).toHaveBeenCalledTimes(1);
  });

  it('文字の入力中・ショートカット・ダイアログの間は何もしない', () => {
    const h = setup();
    press('n', screen.getByLabelText('検索'));
    press('s', document.body, { metaKey: true });
    expect(h.calls()).toBe(0);
    const withDialog = setup({ dialog: true });
    press('Enter');
    expect(withDialog.calls()).toBe(0);
  });

  it('ボタンの上の Enter と、押しっぱなしの Enter は決定にしない。↓ は効く', () => {
    const h = setup();
    const button = screen.getByRole('button', { name: '確定' });
    press('Enter', button);
    press('Enter', document.body, { repeat: true });
    expect(h.onConfirm).not.toHaveBeenCalled();
    press('ArrowDown', button);
    expect(h.onMove).toHaveBeenCalledWith(1);
  });

  it('ダイアログの中のキーとして使うときは、開いていても受ける', () => {
    const h = setup({ dialog: true, inDialog: true });
    press('Enter');
    expect(h.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('役割を選んだ直後の Enter は、選び直しではなく確定にする', () => {
    const h = setup();
    press('Enter', screen.getByRole('radio', { name: '本体' }));
    expect(h.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('無効のときは受けない', () => {
    const h = setup({ enabled: false });
    press('Enter');
    expect(h.calls()).toBe(0);
  });
});

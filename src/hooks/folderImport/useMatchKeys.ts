import { useEffect, useEffectEvent } from 'react';
import { isDialogKeyEvent } from '../../utils/dialogKeyGuard';
import { isImeKeyEvent } from '../../utils/imeGuard';

export interface MatchKeyHandlers {
  onMove: (delta: 1 | -1) => void;
  /** 1〜9。0 始まりの番号で渡す */
  onChoose?: (index: number) => void;
  onConfirm: () => void;
  onRegisterNew?: () => void;
  onSkip: () => void;
  /** 構成を直す */
  onEdit?: () => void;
}

const TYPING = 'input, textarea, select, [contenteditable="true"]';
const PRESSABLE = 'button, a, [role="menuitem"], [role="option"][data-radix-collection-item]';

/**
 * 責務: 照合の一覧を、キーだけで続けて決められるようにする（↑↓ / 1〜9 / Enter / N / S / E）
 * 利用元: useMatchDecisions・useArrangementDialog（PC の幅のときだけ有効にする）
 * 依存: imeGuard / dialogKeyGuard
 * 注意: 文字の入力中・日本語の変換中は何もしない。ダイアログが開いている間も、inDialog でなければ何もしない。
 *       ボタンにフォーカスがあるときの Enter は、そのボタンを押す操作なので横取りしない
 *       （role=radio は別。押し直しても変わらないので、選んだ直後の Enter は確定にする）。
 */
export function useMatchKeys(
  enabled: boolean,
  handlers: MatchKeyHandlers,
  { inDialog = false }: { inDialog?: boolean } = {}
): void {
  const handleKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (isImeKeyEvent(e) || (!inDialog && isDialogKeyEvent(e))) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest(TYPING)) return;

    const { onMove, onChoose, onConfirm, onRegisterNew, onSkip, onEdit } = handlers;
    const key = e.key.toLowerCase();
    if (key === 'enter') {
      if (e.repeat || target?.closest(PRESSABLE)?.matches(':not([role="radio"])')) return;
      onConfirm();
    } else if (key === 'arrowdown') onMove(1);
    else if (key === 'arrowup') onMove(-1);
    else if (/^[1-9]$/.test(key)) onChoose?.(Number(key) - 1);
    else if (key === 'n') onRegisterNew?.();
    else if (key === 's') onSkip();
    else if (key === 'e') onEdit?.();
    else return;
    e.preventDefault();
  });

  useEffect(() => {
    if (!enabled) return;
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}

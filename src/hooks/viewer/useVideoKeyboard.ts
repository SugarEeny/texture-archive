/**
 * 責務: 動画ビューアーのキーボード操作を window keydown で受け、対応ハンドラを呼ぶ。
 * 利用元: useVideoViewerOrchestrator（→ VideoViewerBody）
 * 依存: resolveVideoKeyAction（純粋関数）
 * 注意:
 *   - input/textarea/contenteditable 入力中は無効化。
 *   - ハンドラは ref 経由で最新を参照し、リスナは一度だけ登録する。
 *   - 割当キーは preventDefault（Space のスクロール等を抑止）。
 *   - enabled=false のときはハンドラを呼ばない（動画は useVideoViewerOrchestrator が !anyModalOpen を渡す）。
 *   - ダイアログ（シート・編集・設定など）が開いている間も呼ばない（isDialogKeyEvent）。
 *     Esc でシートとビューアーが同時に閉じない・モーダル内のボタンで Space が再生に化けない。
 */
import { useEffect, useRef } from 'react';
import { resolveVideoKeyAction, type VideoKeyAction } from '../../utils/videoInput';
import { isDialogKeyEvent } from '../../utils/dialogKeyGuard';

type Handlers = Partial<Record<VideoKeyAction, () => void>>;

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.isContentEditable ||
    // シークバー等（Radix Slider の thumb）フォーカス中はスライダー標準のキー操作に委ねる
    // （window 側の seekBy と二重シークになるのを防ぐ）。target が window の場合に備え optional
    el.getAttribute?.('role') === 'slider'
  );
}

export function useVideoKeyboard(handlers: Handlers, enabled = true): void {
  const ref = useRef(handlers);
  const enabledRef = useRef(enabled);
  useEffect(() => {
    ref.current = handlers;
    enabledRef.current = enabled;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!enabledRef.current) return;
      if (isTypingTarget(e.target) || isDialogKeyEvent(e)) return;
      const action = resolveVideoKeyAction(e.key);
      const fn = action ? ref.current[action] : undefined;
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

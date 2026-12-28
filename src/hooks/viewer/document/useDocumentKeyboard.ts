/**
 * 責務: 文章ビューアーのキーボード操作。ページ送り（縦書き時は左右反転）、
 *       バー表示切替（Enter）、閉じる（Escape）を window keydown で受ける。
 *       スクロールモードでは next/prev が「1画面送り」を意味し、上下矢印で小刻みにスクロールする。
 * 利用元: useDocumentViewerOrchestrator（DocumentViewerBody）
 * 依存: isDialogKeyEvent（utils/dialogKeyGuard）
 * 注意: グローバルハンドラはフォーカス中のインタラクティブ要素と二重発火する
 *       （docs/lessons.md）ため、input/textarea/select/contentEditable 上のイベントは無視する。
 *       スクロールコンテナはフォーカスを持たない（body は fixed）ので、スクロールモードでも
 *       ブラウザ標準のキー操作には頼れない。全て自前で処理して preventDefault する。
 *       モーダル表示中は enabled=false にして呼び出し側で殺すこと。加えてダイアログが
 *       開いている間のキーも isDialogKeyEvent で無視する（enabled の配線漏れの保険）。
 *       ハンドラは useEffectEvent で安定化し、購読 effect の依存は enabled のみ
 *       （orchestrator の next/prev は毎レンダー新規アローのため、依存に入れると
 *       window keydown リスナーがほぼ毎レンダー貼り直される）。
 */
import { useEffect, useEffectEvent } from 'react';
import { isDialogKeyEvent } from '../../../utils/dialogKeyGuard';

/** 上下矢印の1回で読み進む量（スクロールモードのみ） */
const LINE_STEP_PX = 64;

interface DocumentKeyboardOptions {
  writingMode: 'horizontal' | 'vertical';
  enabled: boolean;
  next: () => void;
  prev: () => void;
  toggleBar: () => void;
  close: () => void;
  /** 連続スクロールモードか（省略時はページ送り） */
  scrollMode?: boolean;
  /** スクロールモードの小刻みスクロール（読み進み方向が正） */
  scrollByReading?: (delta: number) => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
}

export function useDocumentKeyboard(options: DocumentKeyboardOptions): void {
  const { writingMode, enabled, next, prev, toggleBar, close, scrollMode, scrollByReading } =
    options;

  // useEffectEvent により最新の writingMode/next/prev 等を参照しつつ、購読 effect の再実行を防ぐ
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (isEditableTarget(event.target) || isDialogKeyEvent(event)) return;
    // 縦書き(vertical-rl)はページが右→左に進むため左右キーを反転する
    const forwardKey = writingMode === 'vertical' ? 'ArrowLeft' : 'ArrowRight';
    const backKey = writingMode === 'vertical' ? 'ArrowRight' : 'ArrowLeft';

    // スクロールモードの上下矢印は小刻みスクロール（ページ送りモードでは無視）
    if (scrollMode && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      scrollByReading?.(event.key === 'ArrowDown' ? LINE_STEP_PX : -LINE_STEP_PX);
      return;
    }

    switch (event.key) {
      case forwardKey:
      case ' ':
      case 'PageDown':
        event.preventDefault();
        next();
        break;
      case backKey:
      case 'PageUp':
        event.preventDefault();
        prev();
        break;
      case 'Enter':
        toggleBar();
        break;
      case 'Escape':
        close();
        break;
    }
  });

  useEffect(() => {
    if (!enabled) return;
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}

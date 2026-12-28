/**
 * 責務: 文章ビューアーの読了画面の開閉。「末尾からさらに送ろうとした」ことを見分ける。
 *       ページ送りは next を guardNext で包む（スワイプは useDocumentSwipe の onOverscrollNext）。
 *       連続スクロールはキー / ホイール / 指の操作をここで直接見る。
 * 利用元: useDocumentViewerOrchestrator
 * 依存: utils/document/readingScroll の wheelToReadingDelta / isDialogKeyEvent
 * 注意:
 *   - **末尾に着いただけでは開かない**。連続スクロールでは操作の始まりの時点で末尾に居たものだけを
 *     数える（トラックパッドの慣性・指で読み進めて着いた回・押しっぱなしのキー repeat は数えない）。
 *   - ready（復元の再ピンと実測の完了）前の atEnd は当てにならないので無視する。
 *   - 開いている間のキー操作は画像ビューアーと同じ: 戻る向きのキーで本文へ、Esc は離脱。
 *     呼び出し側は開いている間、ページ送りの購読（navEnabled）を止めること。
 *   - 読了・進捗の記録には関与しない（useDocumentProgress の規則のまま）。
 *   - 画像ビューアーと同じく履歴は積まない（積むと読了画面からの置き換え遷移と衝突する）。
 */
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { wheelToReadingDelta } from '../../../utils/document/readingScroll';
import { isDialogKeyEvent } from '../../../utils/dialogKeyGuard';

/** この間隔が空いたら別のホイール操作とみなす（ms） */
const WHEEL_BURST_GAP_MS = 250;
/** 手の震えを数えないための下限 */
const WHEEL_MIN_DELTA = 4;
/** 末尾からの指の送りとみなす距離（px） */
const TOUCH_MIN_DISTANCE = 60;

interface Options {
  /** 本文コンテナ。未マウントなら null */
  el: HTMLElement | null;
  ready: boolean;
  atEnd: boolean;
  scrollMode: boolean;
  writingMode: 'horizontal' | 'vertical';
  /** 本文の操作を受けてよいか（モーダルを開いている間は false） */
  enabled: boolean;
  /** Esc（ビューアーを閉じる） */
  onExit: () => void;
}

export function useDocumentCompletion(options: Options) {
  const { el, ready, atEnd, scrollMode, writingMode, enabled } = options;
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const reached = ready && atEnd;
  const listening = scrollMode && enabled && !open;
  const vertical = writingMode === 'vertical';

  const guardNext = (advance: () => void) => () => {
    if (reached) show();
    else advance();
  };

  const onScrollKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.repeat || !reached || isDialogKeyEvent(e)) return;
    const forward = ['ArrowDown', 'PageDown', ' ', vertical ? 'ArrowLeft' : 'ArrowRight'];
    if (forward.includes(e.key)) show();
  });

  useEffect(() => {
    if (!listening) return;
    window.addEventListener('keydown', onScrollKey);
    return () => window.removeEventListener('keydown', onScrollKey);
  }, [listening]);

  const burstRef = useRef({ at: -Infinity, fromEnd: false });
  const onWheel = useEffectEvent((e: WheelEvent) => {
    const burst = burstRef.current;
    if (e.timeStamp - burst.at > WHEEL_BURST_GAP_MS) burst.fromEnd = reached;
    burst.at = e.timeStamp;
    const delta = vertical ? wheelToReadingDelta(e, 0) : e.deltaY;
    if (burst.fromEnd && delta >= WHEEL_MIN_DELTA) show();
  });

  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = useEffectEvent((e: TouchEvent) => {
    const t = e.touches[0];
    touchRef.current = reached && e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
  });
  const onTouchEnd = useEffectEvent((e: TouchEvent) => {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start || window.getSelection()?.isCollapsed === false) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    // 読み進む向き: 横書きは指を上へ、縦書き（右から左へ読む）は指を右へ
    const forward = vertical ? dx : -dy;
    const cross = vertical ? dy : dx;
    if (forward >= TOUCH_MIN_DISTANCE && forward > Math.abs(cross)) show();
  });

  useEffect(() => {
    if (!el || !listening) return;
    const passive = { passive: true };
    el.addEventListener('wheel', onWheel, passive);
    el.addEventListener('touchstart', onTouchStart, passive);
    el.addEventListener('touchend', onTouchEnd, passive);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [el, listening]);

  const onOpenKey = useEffectEvent((e: KeyboardEvent) => {
    if (isDialogKeyEvent(e)) return;
    const back = ['ArrowUp', 'PageUp', vertical ? 'ArrowRight' : 'ArrowLeft'];
    if (back.includes(e.key)) {
      e.preventDefault();
      close();
    } else if (e.key === 'Escape') {
      options.onExit();
    }
  });

  useEffect(() => {
    if (!open) return;
    window.addEventListener('keydown', onOpenKey);
    return () => window.removeEventListener('keydown', onOpenKey);
  }, [open]);

  return { open, show, close, guardNext };
}

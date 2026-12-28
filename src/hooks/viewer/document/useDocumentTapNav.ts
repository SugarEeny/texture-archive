/**
 * 責務: 本文面タップのゾーン判定によるページ送り（左/右）とバー表示切替（中央）。
 *       縦書き時はページ進行が右→左になるため左右の意味を反転する。
 *       スクロールモードではページ送りの概念が無いため、どこをタップしてもバー切替のみ。
 * 利用元: useDocumentViewerOrchestrator（DocumentViewerBody の本文面 onClick）
 * 依存: viewerTapZone.computeTapZone（画像ビューアーと同じゾーン比率）
 * 注意: テキスト選択中（Selection が非 collapse）はページ送りを抑止する
 *       （範囲しおり作成の選択操作と競合するため）。
 *       スワイプ由来の合成 click は呼び出し側（orchestrator）で握り潰す。
 */
import type { MouseEvent } from 'react';
import { computeTapZone } from '../viewerTapZone';

interface DocumentTapNavOptions {
  writingMode: 'horizontal' | 'vertical';
  next: () => void;
  prev: () => void;
  toggleBar: () => void;
  /** 連続スクロールモードか（省略時はページ送り） */
  scrollMode?: boolean;
}

export function useDocumentTapNav(
  options: DocumentTapNavOptions
): (event: MouseEvent<HTMLElement>) => void {
  const { writingMode, next, prev, toggleBar, scrollMode } = options;
  return event => {
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;
    if (scrollMode) {
      toggleBar();
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const zone = computeTapZone(event.clientX - rect.left, rect.width);
    if (zone === 'center') {
      toggleBar();
      return;
    }
    const forward = writingMode === 'vertical' ? 'left' : 'right';
    if (zone === forward) next();
    else prev();
  };
}

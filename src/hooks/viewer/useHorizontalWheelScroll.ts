/**
 * 責務: 横スクロール領域（`overflow-x-auto`）の上でのマウスホイールを `scrollLeft` の移動に変える。
 *       `deltaY`（縦回転のホイール）と `deltaX`（トラックパッド横スクロール）の両方を合算して
 *       動かす
 * 利用元: ViewerLayerStrip（レイヤーチップの帯。ピルの横スクロール列）
 * 依存: なし（DOM の wheel イベントのみ）
 * 注意:
 *   - React の `onWheel`（passive 扱い）では `preventDefault` できないため、`elRef.current` へ
 *     `{ passive: false }` で直接購読する（`useViewerWheel.ts` と同じ形）
 *   - **この要素の上のホイールはビューアーのページ送り（`useViewerWheel`）へ渡さない**。
 *     `useViewerWheel` は特定の DOM 要素（キャンバス側）に直接 `addEventListener` しており、
 *     帯（浮遊パネル）はその要素の子孫ではなく兄弟なので、素の bubble では元々そちらへ
 *     届かない。それでも「帯の上では確実にページ送りしない」を保証するため、
 *     このフックは常に `preventDefault`/`stopPropagation` する（将来 DOM 構造が変わっても
 *     安全側に倒す）
 *   - **はみ出していない（`scrollWidth <= clientWidth`）ときも `scrollLeft` は動かさないが、
 *     ページ送りへは渡さない**（帯の上でページが送られると誤操作になりやすいため。
 *     常にこの帯の中で完結させる）
 */
import { useEffect } from 'react';

export function useHorizontalWheelScroll(elRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (el.scrollWidth <= el.clientWidth) return;
      el.scrollLeft += e.deltaX + e.deltaY;
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [elRef]);
}

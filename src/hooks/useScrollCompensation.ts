/**
 * 責務: スクロール容器の外（上）にある要素の高さが変わっても、容器の中身が画面上で動かないようにする
 * 利用元: ControlSections（作品一覧ドロワーの「適用中」列とフィルター本体）
 * 注意: 上の要素が容器の外にあるため、ブラウザのスクロールアンカリング（overflow-anchor）は効かない。
 *       伸びた分だけ scrollTop を足して打ち消す。ResizeObserver のコールバックはレイアウト後・描画前に
 *       走るので、ずれた状態が一瞬見えることはない。
 *       最初の計測は基準にするだけで動かさない（開いた時点の位置をそのまま見せる）。
 *       先頭までスクロールしている状態で縮むと、戻せる余地が無いので補正しきれない。
 */
import { useEffect, type RefObject } from 'react';

export function useScrollCompensation(
  topRef: RefObject<HTMLElement | null>,
  scrollRef: RefObject<HTMLElement | null>
): void {
  useEffect(() => {
    const top = topRef.current;
    if (!top) return;
    let prev: number | null = null;
    const observer = new ResizeObserver(([entry]) => {
      const next = entry.contentRect.height;
      const scroller = scrollRef.current;
      if (prev !== null && scroller) scroller.scrollTop += next - prev;
      prev = next;
    });
    observer.observe(top);
    return () => observer.disconnect();
  }, [topRef, scrollRef]);
}

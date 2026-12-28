/**
 * 責務: 対象要素の外側クリックを capture フェーズで横取りし、コールバックへ振り替える
 * 利用元: src/components/contents/ContentsViewControl.tsx（表示設定ドロワー）
 * 依存: document の pointerdown（capture） / click（capture）
 * 注意: React 19 はルートコンテナへイベントを委譲するため、document の capture リスナは
 *       React の onClick より先に走る。ここで preventDefault + stopPropagation すれば、
 *       背後のカードの onClick もリンクの既定動作も発火しない（＝意図しないページ遷移が起きない）。
 *       止めるのは click だけにすること。pointerdown を止めると背後のスクロールが壊れる。
 *       ハンドラは useEffectEvent で安定化し、購読 effect の依存は enabled だけに保つ。
 *
 *       判定は click の target ではなく pointerdown の位置で行う。タブ切替等で対象要素の
 *       高さが変わり、押し始めた位置から要素がずれると mouseup が背後の要素で起き、
 *       ブラウザは click を mousedown/mouseup の最近共通祖先（document.body 等）へ発火する。
 *       target だけを見ると「内側で押したのに外側扱い」になり誤って閉じてしまうため、
 *       pointerdown の時点で内側だったかを覚えておき click ではそれを読むだけにする
 *       （Radix DismissableLayer と同じ考え方）。
 */
import { useEffect, useEffectEvent, useRef, type RefObject } from 'react';

export function useOutsideClickCapture(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  onOutside: () => void
): void {
  const pressedInsideRef = useRef(false);

  const handlePointerDown = useEffectEvent((e: PointerEvent) => {
    const el = ref.current;
    pressedInsideRef.current = !!el && el.contains(e.target as Node);
  });

  const handleClick = useEffectEvent((e: MouseEvent) => {
    if (pressedInsideRef.current) return;
    const el = ref.current;
    if (!el || el.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopPropagation();
    onOutside();
  });

  useEffect(() => {
    if (!enabled) return;
    const pointerDownListener = (e: PointerEvent) => handlePointerDown(e);
    const clickListener = (e: MouseEvent) => handleClick(e);
    document.addEventListener('pointerdown', pointerDownListener, true);
    document.addEventListener('click', clickListener, true);
    return () => {
      document.removeEventListener('pointerdown', pointerDownListener, true);
      document.removeEventListener('click', clickListener, true);
    };
  }, [enabled]);
}

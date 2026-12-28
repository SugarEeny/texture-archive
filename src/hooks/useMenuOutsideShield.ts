import { useCallback, useEffect, useRef } from 'react';

/**
 * 責務: コンテキストメニュー表示中に body の pointer-events を無効化し、
 *       メニュー外クリックが背後の要素（カード等）に到達するのを防ぐ。
 *       Radix ContextMenu の modal={true} が行う外側遮断のうち、重い処理
 *       （aria-hidden 走査・スクロールロック）を除いた最小限の再現。
 * 利用元: src/components/contents/useContentCardActions.ts
 * 依存: なし（document.body の style のみ）
 * 注意: 復元は onOpenChange(false) 内で同期的に行うが、**それだけでは不十分**:
 *       メニュー項目クリックで Radix モーダルを開くと、モーダルの DismissableLayer の
 *       mount effect がメニューの onOpenChange(false) より先に走り、body の 'none' を
 *       「元の値」として記憶 → モーダルを閉じた時に 'none' へ「復元」され全クリック
 *       不能になる。**メニュー項目からモーダルを開く場合は、開く前に必ず release() を
 *       呼んで同期的にシールドを解除すること**（ContentCard の onDelete 参照）。
 *       メニュー内容は body 直下に Portal されるため、内容側に pointer-events-auto を
 *       付与しないとメニュー自身が押せなくなる。
 */
export function useMenuOutsideShield() {
  const activeRef = useRef(false);
  const originalRef = useRef('');

  const restore = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    document.body.style.pointerEvents = originalRef.current;
  }, []);

  const onOpenChange = useCallback(
    (open: boolean) => {
      if (!open) {
        restore();
        return;
      }
      if (activeRef.current) return;
      activeRef.current = true;
      originalRef.current = document.body.style.pointerEvents;
      document.body.style.pointerEvents = 'none';
    },
    [restore]
  );

  // メニューを開いたままカードが仮想リストからアンマウントされた場合の復元漏れ防止
  useEffect(() => restore, [restore]);

  // release: メニュー項目から Radix モーダルを開く直前に呼ぶ明示解除（冪等）
  return { onOpenChange, release: restore };
}

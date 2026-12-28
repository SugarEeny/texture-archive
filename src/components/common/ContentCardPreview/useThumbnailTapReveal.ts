import { useCallback, useEffect, useState, type RefObject } from 'react';

/**
 * タッチ端末（hover: none）でサムネ枠のタイルをタップで出し入れする。
 * - 未表示の 1 回目のタップは表示だけ（picker は開かない）
 * - 表示中に膜の面を押したら閉じるだけ
 * - 外側の pointerdown でも閉じる（表示中だけリスナーを張る）
 * hover のある端末では従来どおり枠のクリックで picker を開く。
 */
export function useThumbnailTapReveal(rootRef: RefObject<HTMLElement | null>) {
  const [revealed, setRevealed] = useState(false);

  const dismiss = useCallback(() => setRevealed(false), []);

  const handleAreaClick = useCallback((openPicker: () => void) => {
    // 判定はクリック時に行う（接続・切断で変わりうる）
    if (!window.matchMedia?.('(hover: none)')?.matches) {
      openPicker();
      return;
    }
    setRevealed((r) => !r);
  }, []);

  useEffect(() => {
    if (!revealed) return;
    const onPointerDown = (e: PointerEvent) => {
      const root = rootRef.current;
      if (root && e.target instanceof Node && root.contains(e.target)) return;
      setRevealed(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [revealed, rootRef]);

  return { revealed, dismiss, handleAreaClick };
}

import React, { useState, useCallback, useRef, useEffect } from 'react';

/**
 * スロット一覧の高さをドラッグで調整するためのフック。
 * slotListHeights: slotId → height のマップ
 * startResize: リサイズ開始時にイベントにバインド
 */
export function useSlotResize() {
  const [slotListHeights, setSlotListHeights] = useState<Record<string, number>>({});
  const resizingState = useRef<{ slotId: string; startY: number; startHeight: number } | null>(
    null
  );

  const handleResizeMove = useCallback((e: MouseEvent) => {
    if (!resizingState.current) return;
    const { slotId, startY, startHeight } = resizingState.current;
    setSlotListHeights((prev) => ({
      ...prev,
      [slotId]: Math.max(0, startHeight + e.clientY - startY)
    }));
  }, []);

  // mouseup は { once: true } で自動解除されるため、自身を removeEventListener する必要がない
  const handleResizeEnd = useCallback(() => {
    resizingState.current = null;
    document.body.style.cursor = '';
    document.removeEventListener('mousemove', handleResizeMove);
  }, [handleResizeMove]);

  const startResize = useCallback(
    (e: React.MouseEvent, slotId: string, currentHeight: number) => {
      e.preventDefault();
      e.stopPropagation();
      resizingState.current = { slotId, startY: e.clientY, startHeight: currentHeight };
      document.body.style.cursor = 'ns-resize';
      document.addEventListener('mousemove', handleResizeMove);
      document.addEventListener('mouseup', handleResizeEnd, { once: true });
    },
    [handleResizeMove, handleResizeEnd]
  );

  useEffect(() => {
    return () => {
      document.removeEventListener('mousemove', handleResizeMove);
      document.removeEventListener('mouseup', handleResizeEnd);
    };
  }, [handleResizeMove, handleResizeEnd]);

  return { slotListHeights, startResize };
}

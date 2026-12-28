/**
 * 連続縦スクロールモードのタップ領域ホバーカーソル管理フック。
 *
 * 利用元: ViewerVerticalScroll
 * 依存: computeTapZoneVertical / viewerTapZone
 *
 * 注意:
 *   - onTap が未設定（クリック無効）の場合はカーソル変更しない
 */
import { useState, useCallback } from 'react';
import { computeTapZoneVertical } from './viewerTapZone';
import { CHEVRON_UP_CURSOR, CHEVRON_DOWN_CURSOR } from './viewerCursors';

export function useVerticalHoverCursor(enabled: boolean) {
  const [hoverZone, setHoverZone] = useState<'top' | 'center' | 'bottom' | null>(null);

  const onMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!enabled) return;
      const rect = e.currentTarget.getBoundingClientRect();
      setHoverZone(computeTapZoneVertical(e.clientY - rect.top, rect.height));
    },
    [enabled]
  );

  const onMouseLeave = useCallback(() => setHoverZone(null), []);

  const cursor =
    hoverZone === 'top'
      ? CHEVRON_UP_CURSOR
      : hoverZone === 'bottom'
        ? CHEVRON_DOWN_CURSOR
        : 'default';

  return { cursor, onMouseMove, onMouseLeave };
}

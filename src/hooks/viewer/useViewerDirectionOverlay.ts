import { useState, useEffect } from 'react';
import { DIRECTION_OVERLAY_DISPLAY_MS } from './viewerZoomConstants';

/**
 * direction または pageMode が変わったときにオーバーレイを表示するフック。
 * @param ready false の間は表示しない（初回ページロード完了まで抑制するため）。省略時は true。
 */
export function useViewerDirectionOverlay(overlayKey?: string, ready = true) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ready) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- オーバーレイ表示タイマーの状態機械
    setVisible(true);
    const t = setTimeout(() => setVisible(false), DIRECTION_OVERLAY_DISPLAY_MS);
    return () => clearTimeout(t);
  }, [overlayKey, ready]);
  return { visible };
}

import { useState, useEffect, useRef } from 'react';
import type { ViewerZoomMode } from '../../types/viewer';
import { OVERLAY_DURATION_MS } from './viewerZoomConstants';

export function useZoomModeOverlay(mode: ViewerZoomMode) {
  const [overlayMode, setOverlayMode] = useState<ViewerZoomMode | null>(null);
  const [visible, setVisible] = useState(false);
  const prevModeRef = useRef<ViewerZoomMode | null>(null);

  useEffect(() => {
    if (prevModeRef.current === null) {
      prevModeRef.current = mode;
      return;
    }
    if (prevModeRef.current === mode) return;
    prevModeRef.current = mode;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- オーバーレイ表示タイマーの状態機械
    setOverlayMode(mode);
    setVisible(true);
    const t = setTimeout(() => setVisible(false), OVERLAY_DURATION_MS);
    return () => clearTimeout(t);
  }, [mode]);

  return { overlayMode, visible };
}

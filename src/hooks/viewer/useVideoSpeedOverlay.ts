/**
 * 責務: 再生速度変更時に一定時間だけオーバーレイを表示するための状態管理。
 *       rate が変化したとき visible=true にし、OVERLAY_DURATION_MS 後に false へ戻す。
 * 利用元: useVideoViewerOrchestrator（speedOverlay として return し VideoViewerBody へ渡す）
 * 依存: viewerZoomConstants.OVERLAY_DURATION_MS
 * 注意: 初回マウントでは点滅させない（prevRef===null ガード）。
 */
import { useState, useEffect, useRef } from 'react';
import { OVERLAY_DURATION_MS } from './viewerZoomConstants';

export function useVideoSpeedOverlay(rate: number) {
  const [overlayRate, setOverlayRate] = useState<number>(rate);
  const [visible, setVisible] = useState(false);
  const prevRateRef = useRef<number | null>(null);

  useEffect(() => {
    if (prevRateRef.current === null) {
      prevRateRef.current = rate;
      return;
    }
    if (prevRateRef.current === rate) return;
    prevRateRef.current = rate;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- オーバーレイ表示タイマーの状態機械
    setOverlayRate(rate);
    setVisible(true);
    const t = setTimeout(() => setVisible(false), OVERLAY_DURATION_MS);
    return () => clearTimeout(t);
  }, [rate]);

  return { overlayRate, visible };
}

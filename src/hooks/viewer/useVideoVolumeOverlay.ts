/**
 * 責務: 音量変更時に一定時間だけオーバーレイを表示するための状態管理。
 *       volume/muted から派生する percent が変化したとき visible=true にし、
 *       OVERLAY_DURATION_MS 後に false へ戻す。
 * 利用元: useVideoViewerOrchestrator（volumeOverlay として return し VideoViewerBody へ渡す）
 * 依存: viewerZoomConstants.OVERLAY_DURATION_MS
 * 注意: 初回マウントでは点滅させない（prevRef===null ガード）。
 *       muted 時は percent=0 として扱い（VideoTransport.tsx の表示仕様と統一）、
 *       muted→unmuted の切替も percent 変化とみなしてフラッシュする。
 */
import { useState, useEffect, useRef } from 'react';
import { OVERLAY_DURATION_MS } from './viewerZoomConstants';

export function useVideoVolumeOverlay(volume: number, muted: boolean) {
  const percent = muted ? 0 : Math.round(volume * 100);
  const [overlayPercent, setOverlayPercent] = useState(percent);
  const [overlayMuted, setOverlayMuted] = useState(muted);
  const [visible, setVisible] = useState(false);
  const prevRef = useRef<number | null>(null);

  useEffect(() => {
    if (prevRef.current === null) {
      prevRef.current = percent;
      return;
    }
    if (prevRef.current === percent) return;
    prevRef.current = percent;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- オーバーレイ表示タイマーの状態機械
    setOverlayPercent(percent);
    setOverlayMuted(muted);
    setVisible(true);
    const t = setTimeout(() => setVisible(false), OVERLAY_DURATION_MS);
    return () => clearTimeout(t);
  }, [percent, muted]);

  return { overlayPercent, overlayMuted, visible };
}

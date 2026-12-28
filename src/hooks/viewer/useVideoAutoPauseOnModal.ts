/**
 * 責務: モーダルが開いたとき動画を自動一時停止し、閉じたら（開く前に再生中だったなら）自動再開する
 * 利用元: useVideoViewerOrchestrator
 * 依存: useVideoPauseOnModal（設定値）/ HTMLVideoElement（videoRef）
 * 注意: anyModalOpen が false → true に変わった瞬間に再生状態を記憶して pause()。
 *       true → false に変わったとき wasPlayingRef が true なら play()（失敗は無視）。
 *       設定 OFF または videoRef.current が null のときは何もしない。
 */
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useVideoPauseOnModal } from './useVideoPauseOnModal';

export function useVideoAutoPauseOnModal(
  videoRef: RefObject<HTMLVideoElement | null>,
  anyModalOpen: boolean
): void {
  const { pauseOnModal } = useVideoPauseOnModal();
  const wasPlayingRef = useRef(false);

  useEffect(() => {
    if (!pauseOnModal) return;
    const v = videoRef.current;
    if (!v) return;

    if (anyModalOpen) {
      wasPlayingRef.current = !v.paused;
      if (!v.paused) v.pause();
    } else {
      if (wasPlayingRef.current) {
        wasPlayingRef.current = false;
        v.play()?.catch(() => {});
      }
    }
  }, [anyModalOpen, pauseOnModal, videoRef]);
}

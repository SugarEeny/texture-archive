import { useCallback, useEffect, useState } from 'react';
import type { RefObject } from 'react';

/**
 * 責務: 動画ビューアーのフルスクリーンと「横向きで自動フルスクリーン」を扱う。
 * 利用元: VideoViewerBody
 * 依存: Fullscreen API / matchMedia(orientation)
 * 注意: iPhone は非 video 要素の Fullscreen API 不可のため、その場合は CSS 擬似
 *       フルスクリーン（isFullscreen state）にフォールバックし自作 UI を維持する。
 */
export function useVideoFullscreenOrientation(containerRef: RefObject<HTMLElement | null>) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  const enter = useCallback(() => {
    const el = containerRef.current;
    if (el?.requestFullscreen) el.requestFullscreen().catch(() => setIsFullscreen(true));
    else setIsFullscreen(true);
  }, [containerRef]);

  const exit = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setIsFullscreen(false);
  }, []);

  const toggle = useCallback(() => {
    if (isFullscreen || document.fullscreenElement) exit();
    else enter();
  }, [isFullscreen, enter, exit]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(orientation: landscape)');
    const onChange = (e: MediaQueryListEvent) => (e.matches ? enter() : exit());
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [enter, exit]);

  return { isFullscreen, toggle };
}

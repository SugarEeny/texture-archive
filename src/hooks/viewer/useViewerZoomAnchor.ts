import { useRef, useLayoutEffect } from 'react';
import type { RefObject } from 'react';

type Anchor = { x: number; y: number };
type Pending = Anchor & { oldScale: number };

export function useViewerZoomAnchor(
  canvasRef: RefObject<HTMLElement | null>,
  modeScale: number,
  containerOverflow: 'hidden' | 'auto'
): { captureAnchor: (anchor: Anchor) => void } {
  const pendingRef = useRef<Pending | null>(null);
  const overflowRef = useRef(containerOverflow);
  overflowRef.current = containerOverflow;
  const modeScaleRef = useRef(modeScale);
  modeScaleRef.current = modeScale;

  useLayoutEffect(() => {
    const pending = pendingRef.current;
    if (!pending || overflowRef.current !== 'auto') {
      pendingRef.current = null;
      return;
    }
    const el = canvasRef.current;
    if (!el || pending.oldScale === 0) {
      pendingRef.current = null;
      return;
    }
    const ratio = modeScale / pending.oldScale;
    el.scrollLeft = (el.scrollLeft + pending.x) * ratio - pending.x;
    el.scrollTop = (el.scrollTop + pending.y) * ratio - pending.y;
    pendingRef.current = null;
  }, [modeScale]); // eslint-disable-line react-hooks/exhaustive-deps

  const captureAnchor = (anchor: Anchor) => {
    pendingRef.current = { ...anchor, oldScale: modeScaleRef.current };
  };

  return { captureAnchor };
}

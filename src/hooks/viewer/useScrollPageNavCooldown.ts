import { useState, useEffect, useRef } from 'react';
import { SCROLL_NAV_COOLDOWN_MS } from './viewerZoomConstants';

export function useScrollPageNavCooldown(pageNumber: number): boolean {
  const [disabled, setDisabled] = useState(false);
  const prevRef = useRef<number | null>(null);

  useEffect(() => {
    if (prevRef.current === null) {
      prevRef.current = pageNumber;
      return;
    }
    if (prevRef.current === pageNumber) return;
    prevRef.current = pageNumber;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ページ遷移クールダウンのタイマー状態機械
    setDisabled(true);
    const t = setTimeout(() => setDisabled(false), SCROLL_NAV_COOLDOWN_MS);
    return () => clearTimeout(t);
  }, [pageNumber]);

  return disabled;
}

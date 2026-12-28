import { useEffect, useRef } from 'react';
import { SCROLL_NAV_COOLDOWN_MS } from './viewer/viewerZoomConstants';

/**
 * 責務: 一覧カードのサムネイル上でのホイール操作によるバリアント切替。
 *       横方向優勢（|deltaX| > |deltaY|）または Shift+ホイールのみを切替操作として扱い、
 *       縦方向優勢のホイールは preventDefault せず一覧の縦スクロールへ委譲する。
 *       切替後は SCROLL_NAV_COOLDOWN_MS の間クールダウンし、連続ホイールでの飛び越えを防ぐ
 *       （viewer の useViewerWheel / useScrollPageNavCooldown と同じ定数・考え方）。
 * 利用元: useCardVariantCarousel（ポインタ系ジェスチャと分離した wheel 経路として合成）
 * 依存: viewer/viewerZoomConstants（SCROLL_NAV_COOLDOWN_MS）
 * 注意: 横方向優勢時に preventDefault するため非パッシブ（passive: false）で登録する。
 *       count <= 1 の場合はリスナー自体を張らない。
 */
export function useCardVariantWheelNav(
  elRef: React.RefObject<HTMLElement | null>,
  count: number,
  goNext: () => void,
  goPrev: () => void
) {
  const cooldownRef = useRef(false);

  useEffect(() => {
    const el = elRef.current;
    if (!el || count <= 1) return;
    const handler = (e: WheelEvent) => {
      const isHorizontal = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY);
      if (!isHorizontal) return; // 縦方向優勢は一覧スクロールに委譲（preventDefault しない）
      e.preventDefault();
      if (cooldownRef.current) return;
      cooldownRef.current = true;
      // Shift+ホイールはブラウザが横スクロールとして解釈し deltaX に量を入れる（deltaY=0）ことが多いが、
      // deltaY 側に量が入る環境もあるため、実際に値が入っている軸を優先する
      const delta = e.deltaX !== 0 ? e.deltaX : e.deltaY;
      if (delta > 0) goNext();
      else if (delta < 0) goPrev();
      setTimeout(() => {
        cooldownRef.current = false;
      }, SCROLL_NAV_COOLDOWN_MS);
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [elRef, count, goNext, goPrev]);
}

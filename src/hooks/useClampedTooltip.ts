/**
 * 責務: progress-bar コンテナ内で percent 位置の吹き出し要素をクランプ配置する。
 *       条件付き mount でも shown トグルを deps に含めることで remount 後も再計算する。
 * 利用元: src/components/ContentProgressBar（progress-tooltip / time-label）
 * 依存: なし（useLayoutEffect + ResizeObserver のみ）
 * 注意: containerRef は progress-bar-container を指すこと。
 *       percent=null または shown=false の場合は配置を行わない。
 */
import { useRef, useLayoutEffect, RefObject } from 'react';

const EDGE_MARGIN = 4;

/** barW 幅のコンテナ内で tipW 幅の吹き出しを percent% に配置する際の left px（端クランプ付き） */
export function computeClampedPx(barW: number, tipW: number, percent: number): number {
  const desired = (percent / 100) * barW;
  const half = tipW / 2;
  return Math.max(half + EDGE_MARGIN, Math.min(barW - half - EDGE_MARGIN, desired));
}

export function useClampedTooltip(
  containerRef: RefObject<HTMLElement | null>,
  percent: number | null,
  shown: boolean
): RefObject<HTMLDivElement | null> {
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    const container = containerRef.current;
    if (!shown || percent == null || !tooltip || !container) return;
    const px = computeClampedPx(container.offsetWidth, tooltip.offsetWidth, percent);
    tooltip.style.left = `${px}px`;
    tooltip.style.transform = 'translateX(-50%)';
  }, [containerRef, percent, shown]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || !shown || percent == null) return;
    const ro = new ResizeObserver(() => {
      const tooltip = tooltipRef.current;
      if (!tooltip) return;
      const px = computeClampedPx(container.offsetWidth, tooltip.offsetWidth, percent!);
      tooltip.style.left = `${px}px`;
      tooltip.style.transform = 'translateX(-50%)';
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [containerRef, percent, shown]);

  return tooltipRef;
}

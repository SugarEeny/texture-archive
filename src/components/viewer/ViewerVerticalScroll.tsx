import { useRef, type RefCallback, type RefObject } from 'react';
import type { ViewerZoomMode } from '../../types/viewer';
import type { PageQuality } from '../../types/pageQuality';
import { useContainerSize } from '../../hooks/viewer/useContainerSize';
import { useVerticalScrollCore } from '../../hooks/viewer/useVerticalScrollCore';
import { computeTrailingSpacer } from '../../hooks/viewer/useVerticalScrollLayout';
import { useVerticalHoverCursor } from '../../hooks/viewer/useVerticalHoverCursor';
import { computeTapZoneVertical, type TapZoneVertical } from '../../hooks/viewer/viewerTapZone';
import { ViewerVerticalScrollSlots } from './ViewerVerticalScrollSlots';

interface Props {
  contentId: number;
  totalPages: number;
  currentPage: number;
  naturalSizes: Map<number, { width: number; height: number }>;
  zoomMode: ViewerZoomMode;
  modeScale?: number;
  /** 全体表示で原寸より大きく引き伸ばすか（既定 false = 原寸が上限）*/
  fitUpscale?: boolean;
  imageGap: number;
  onPageChange: (page: number) => void;
  onTap?: (zone: TapZoneVertical) => void;
  onCtrlWheel?: (delta: number, anchor: { x: number; y: number }) => void;
  onScrollFractionChange?: (f: number) => void;
  snapToPageRef: RefObject<((page: number, behavior?: ScrollBehavior) => void) | null>;
  snapByRef?: RefObject<((delta: number, behavior?: ScrollBehavior) => void) | null>;
  quality?: PageQuality;
  className?: string;
  imgRef: RefCallback<HTMLImageElement>;
}

export function ViewerVerticalScroll({
  contentId,
  totalPages,
  currentPage,
  naturalSizes,
  zoomMode,
  modeScale = 1,
  fitUpscale = false,
  imageGap,
  onPageChange,
  onTap,
  onCtrlWheel,
  onScrollFractionChange,
  snapToPageRef,
  snapByRef,
  quality,
  className,
  imgRef
}: Props) {
  const outerRef = useRef<HTMLDivElement>(null);
  const { w: containerW, h: containerH } = useContainerSize(outerRef);
  const { scrollRef, heights, visibleRange } = useVerticalScrollCore({
    totalPages,
    currentPage,
    naturalSizes,
    zoomMode,
    modeScale,
    fitUpscale,
    imageGap,
    containerW,
    containerH,
    onPageChange,
    snapToPageRef,
    snapByRef,
    onCtrlWheel,
    onScrollFractionChange
  });
  const trailingSpacer = computeTrailingSpacer(heights, containerH);
  const { cursor, onMouseMove, onMouseLeave } = useVerticalHoverCursor(!!onTap);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onTap) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onTap(computeTapZoneVertical(e.clientY - rect.top, rect.height));
  };

  return (
    <div
      ref={outerRef}
      className={`overflow-hidden ${className ?? ''}`}
      style={{ cursor }}
      onClick={handleClick}
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
    >
      {/* pt は safe-area（ノッチ）回避。snap は offsets[idx] への scrollTo のままで整合する
          （全スロットが padding 分ずれるため、snap 後の各ページ上端は常にノッチ下に来る）。
          回転リマップに追従するため env() ではなく --viewer-safe-top を使う */}
      <div
        ref={scrollRef}
        className={`h-full overflow-y-auto pt-[var(--viewer-safe-top)] ${zoomMode === 'dot' ? 'overflow-x-auto' : 'overflow-x-hidden'}`}
      >
        <ViewerVerticalScrollSlots
          contentId={contentId}
          totalPages={totalPages}
          heights={heights}
          containerH={containerH}
          containerW={containerW}
          imageGap={imageGap}
          visibleRange={visibleRange}
          zoomMode={zoomMode}
          modeScale={modeScale}
          naturalSizes={naturalSizes}
          quality={quality}
          imgRef={imgRef}
        />
        {trailingSpacer > 0 && <div aria-hidden style={{ height: trailingSpacer }} />}
      </div>
    </div>
  );
}

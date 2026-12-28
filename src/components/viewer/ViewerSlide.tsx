import type { RefCallback, RefObject } from 'react';
import type { PageGroup } from '../../hooks/viewer/pageGrouping';
import type { ViewerDirection, ViewerZoomMode } from '../../types/viewer';
import type { PageQuality } from '../../types/pageQuality';
import { getImgStyle, getImgClass } from './viewerSlideImg';
import { ViewerPageImage } from './ViewerPageImage';

interface ViewerSlideProps {
  contentId: number;
  group: PageGroup;
  direction: ViewerDirection;
  zoomMode: ViewerZoomMode;
  imageGap: number;
  naturalSizes: Map<number, { width: number; height: number }>;
  modeScale: number;
  quality?: PageQuality;
  zoomLevel?: number;
  panOffset?: { x: number; y: number };
  contentRef?: RefObject<HTMLDivElement | null>;
  alignClass: string;
  justifyClass: string;
  marginAutoClass: string;
  /**
   * 拡大時の補間を当てる callback ref（省略可にしない）。
   * 3つの描画パスすべてが配る必要があり、省略可能にすると渡し忘れが型でも検知できなくなる。
   */
  imgRef: RefCallback<HTMLImageElement>;
}

export function ViewerSlide({
  contentId,
  group,
  direction,
  zoomMode,
  imageGap,
  naturalSizes,
  modeScale,
  quality,
  zoomLevel = 1,
  panOffset = { x: 0, y: 0 },
  contentRef,
  alignClass,
  justifyClass,
  marginAutoClass,
  imgRef
}: ViewerSlideProps) {
  // ltr（左綴じ）は若いページを左に、rtl/ttb（右綴じ）は若いページを右に配置
  const pages =
    group.kind === 'pair'
      ? direction === 'ltr'
        ? [group.right, group.left]
        : [group.left, group.right]
      : [group.page];
  const transform = `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomLevel})`;

  return (
    <div
      ref={contentRef}
      className={`relative z-20 flex h-full ${alignClass} ${justifyClass} ${marginAutoClass} pointer-events-none`}
      style={{ transform, gap: imageGap + 'px' }}
    >
      {pages.map((page) => (
        <ViewerPageImage
          key={page}
          imgRef={imgRef}
          contentId={contentId}
          page={page}
          quality={quality}
          alt={`ページ ${page}`}
          className={getImgClass(zoomMode)}
          style={getImgStyle(page, naturalSizes, modeScale)}
        />
      ))}
    </div>
  );
}

import type { RefCallback } from 'react';
import type { ViewerZoomMode } from '../../types/viewer';
import type { PageQuality } from '../../types/pageQuality';
import { getImgClass, getImgStyle } from './viewerSlideImg';
import { ViewerPageImage } from './ViewerPageImage';

interface Props {
  contentId: number;
  totalPages: number;
  heights: number[];
  containerH: number;
  containerW: number;
  imageGap: number;
  visibleRange: { start: number; end: number };
  zoomMode: ViewerZoomMode;
  modeScale: number;
  naturalSizes: Map<number, { width: number; height: number }>;
  quality?: PageQuality;
  imgRef: RefCallback<HTMLImageElement>;
}

export function ViewerVerticalScrollSlots({
  contentId,
  totalPages,
  heights,
  containerH,
  containerW,
  imageGap,
  visibleRange,
  zoomMode,
  modeScale,
  naturalSizes,
  quality,
  imgRef
}: Props) {
  return Array.from({ length: totalPages }, (_, i) => {
    const page = i + 1;
    const isVisible = i >= visibleRange.start && i <= visibleRange.end;
    const isDot = zoomMode === 'dot';
    const natural = naturalSizes.get(page);
    const imgW = (natural?.width ?? 0) * modeScale;
    const justify = isDot && imgW > containerW ? 'justify-start' : 'justify-center';
    const clip = isDot ? '' : 'overflow-hidden';
    const slotHeight = heights[i] || containerH;
    // fit / fit-width には modeScale=1 が渡ってくる（高さはスロット側で算出する経路）。
    // 寸法は style で明示するので、確定済みのスロット高から実効倍率を逆算する。
    const isFitLike = zoomMode === 'fit' || zoomMode === 'fit-width';
    const imgScale =
      isFitLike && natural && natural.height > 0 ? slotHeight / natural.height : modeScale;
    return (
      <div
        key={page}
        className={`flex items-center ${justify} ${clip}`.trimEnd()}
        style={{
          height: slotHeight,
          marginBottom: i < totalPages - 1 ? imageGap : 0
        }}
      >
        {isVisible && (
          <ViewerPageImage
            imgRef={imgRef}
            contentId={contentId}
            page={page}
            quality={quality}
            alt={`ページ ${page}`}
            className={getImgClass(zoomMode)}
            style={getImgStyle(page, naturalSizes, imgScale)}
          />
        )}
      </div>
    );
  });
}

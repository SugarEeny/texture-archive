import type { CSSProperties, RefCallback } from 'react';
import type { PageGroup } from '../../hooks/viewer/pageGrouping';
import type { ViewerDirection, ViewerZoomMode } from '../../types/viewer';
import type { PageQuality } from '../../types/pageQuality';
import { ViewerSlide } from './ViewerSlide';

interface ViewerSlideSlotProps {
  contentId: number;
  group: PageGroup | null;
  direction: ViewerDirection;
  zoomMode: ViewerZoomMode;
  imageGap: number;
  naturalSizes: Map<number, { width: number; height: number }>;
  modeScale: number;
  quality?: PageQuality;
  style?: CSSProperties;
  imgRef: RefCallback<HTMLImageElement>;
}

export function ViewerSlideSlot({
  contentId,
  group,
  direction,
  zoomMode,
  imageGap,
  naturalSizes,
  modeScale,
  quality,
  style,
  imgRef
}: ViewerSlideSlotProps) {
  return (
    <div className='absolute inset-0 flex items-center justify-center' style={style}>
      {group && (
        <ViewerSlide
          contentId={contentId}
          group={group}
          direction={direction}
          zoomMode={zoomMode}
          imageGap={imageGap}
          naturalSizes={naturalSizes}
          modeScale={modeScale}
          quality={quality}
          alignClass='items-center'
          justifyClass='justify-center'
          marginAutoClass=''
          imgRef={imgRef}
        />
      )}
    </div>
  );
}

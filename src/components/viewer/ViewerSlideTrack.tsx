import { forwardRef, useRef, useEffect } from 'react';
import type { ViewerSlideTrackProps } from '../../types/viewer';
import type { PageGroup } from '../../hooks/viewer/pageGrouping';
import { ViewerSlide } from './ViewerSlide';
import { ViewerSlideSlot } from './ViewerSlideSlot';
import { useViewerSlideTrackState } from './useViewerSlideTrackState';

/**
 * group 由来の安定 key を生成する。スロットのリマウントを防ぎデコード済みビットマップを保持する。
 * fitEpoch が変化した時だけ末尾に付与してリマウントを強制する
 * （iOS が拡大方向のスロット box に fit 画像を再フィットしない問題への対処。回転時のみ意図的に発火）。
 */
const slotKey = (
  group: PageGroup | null,
  role: 'prev' | 'current' | 'next',
  fitEpoch: string | number = 0
) => {
  const base =
    group === null
      ? `${role}-empty`
      : group.kind === 'pair'
        ? `p${group.right}-${group.left}`
        : `s${group.page}`;
  return `${base}#${fitEpoch}`;
};

export const ViewerSlideTrack = forwardRef<HTMLDivElement, ViewerSlideTrackProps>(
  (
    {
      contentId,
      currentGroup,
      prevGroup,
      nextGroup,
      zoomMode,
      imageGap,
      naturalSizes,
      resolveScale,
      quality,
      direction,
      containerWidth,
      containerHeight,
      onPageChange,
      onTap,
      onCommitZoom,
      rotation,
      fitEpoch,
      className,
      imgRef
    },
    ref
  ) => {
    const trackRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!ref) return;
      if (typeof ref === 'function') ref(trackRef.current);
      else (ref as React.MutableRefObject<HTMLDivElement | null>).current = trackRef.current;
    });

    const { pinchScale, pinchOrigin, isFit, trackStyle, prevSlotGroup, nextSlotGroup } =
      useViewerSlideTrackState({
        trackRef,
        direction,
        prevGroup,
        nextGroup,
        containerWidth,
        containerHeight,
        onPageChange,
        onTap,
        onCommitZoom,
        zoomMode,
        rotation
      });

    const isVertical = direction === 'ttb';
    // modeScale はスロットごとに解決する（グループが違えば fit の倍率も違う）
    const slideProps = {
      contentId,
      direction,
      zoomMode,
      imageGap,
      naturalSizes,
      quality,
      imgRef
    };
    const pinchOriginStyle = pinchOrigin
      ? `${pinchOrigin.x}px ${pinchOrigin.y}px`
      : 'center center';

    if (!isFit) {
      return (
        <div
          ref={trackRef}
          className={`overflow-auto touch-none select-none bg-black ${className ?? ''}`}
        >
          <div
            className='flex min-h-full min-w-full [align-items:safe_center] [justify-content:safe_center]'
            style={{ transform: `scale(${pinchScale})`, transformOrigin: pinchOriginStyle }}
          >
            <ViewerSlide
              {...slideProps}
              group={currentGroup}
              modeScale={resolveScale(currentGroup)}
              alignClass='items-center'
              justifyClass='justify-center'
              marginAutoClass=''
            />
          </div>
        </div>
      );
    }

    return (
      <div
        ref={trackRef}
        className={`overflow-hidden touch-none select-none bg-black ${className ?? ''}`}
      >
        <div className='absolute inset-0' style={trackStyle}>
          <ViewerSlideSlot
            key={slotKey(prevSlotGroup, 'prev', fitEpoch)}
            {...slideProps}
            group={prevSlotGroup}
            modeScale={resolveScale(prevSlotGroup)}
            style={{ transform: isVertical ? 'translateY(-100%)' : 'translateX(-100%)' }}
          />
          <ViewerSlideSlot
            key={slotKey(currentGroup, 'current', fitEpoch)}
            {...slideProps}
            group={currentGroup}
            modeScale={resolveScale(currentGroup)}
            style={
              pinchScale !== 1
                ? { transform: `scale(${pinchScale})`, transformOrigin: pinchOriginStyle }
                : undefined
            }
          />
          <ViewerSlideSlot
            key={slotKey(nextSlotGroup, 'next', fitEpoch)}
            {...slideProps}
            group={nextSlotGroup}
            modeScale={resolveScale(nextSlotGroup)}
            style={{ transform: isVertical ? 'translateY(100%)' : 'translateX(100%)' }}
          />
        </div>
      </div>
    );
  }
);
ViewerSlideTrack.displayName = 'ViewerSlideTrack';

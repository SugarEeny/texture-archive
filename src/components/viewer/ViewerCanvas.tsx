import { forwardRef, useState, useEffect, useRef, type RefCallback, type RefObject } from 'react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import {
  getGroupPages,
  orderPagesForDisplay,
  formatPageLabel,
  type PageGroup
} from '../../hooks/viewer/pageGrouping';
import {
  computeTapZone,
  computeTapZoneVertical,
  type TapZone,
  type TapZoneVertical
} from '../../hooks/viewer/viewerTapZone';
import { useCanvasPageCommit } from '../../hooks/viewer/useCanvasPageCommit';
import type { ViewerZoomMode } from '../../types/viewer';
import type { PageQuality } from '../../types/pageQuality';
import { ViewerSlide } from './ViewerSlide';
import { viewerCursor } from './viewerCursor';

const IDLE_HIDE_MS = 2000;

interface Props {
  contentId: number;
  group: PageGroup;
  totalPages: number;
  zoomLevel: number;
  panOffset: { x: number; y: number };
  contentRef?: RefObject<HTMLDivElement | null>;
  zoomSource: 'none' | 'longpress' | 'wheel';
  isDragging: boolean;
  className?: string;
  zoomMode: ViewerZoomMode;
  imageGap: number;
  naturalSizes: Map<number, { width: number; height: number }>;
  resolveScale: (group: PageGroup | null) => number;
  quality?: PageQuality;
  containerOverflow: 'hidden' | 'auto';
  direction: 'ltr' | 'rtl' | 'ttb';
  onDoubleTap?: () => void;
  forceCenterX?: boolean;
  forceCenterY?: boolean;
  /** PREV 遷移なら 'bottom'（最下部表示）、NEXT/GOTO なら 'top'（最上部表示） */
  enterEdge?: 'top' | 'bottom';
  /** 初回ページのロード完了時に一度だけ呼ばれるコールバック */
  onReady?: () => void;
  imgRef: RefCallback<HTMLImageElement>;
}

export const ViewerCanvas = forwardRef<HTMLDivElement, Props>(
  (
    {
      contentId,
      group,
      totalPages,
      zoomLevel,
      panOffset,
      contentRef,
      zoomSource,
      isDragging,
      className,
      zoomMode,
      imageGap,
      naturalSizes,
      resolveScale,
      quality,
      containerOverflow,
      direction,
      onDoubleTap,
      forceCenterX = false,
      forceCenterY = false,
      enterEdge = 'top',
      onReady,
      imgRef
    },
    ref
  ) => {
    const { displayedGroup, displayedQuality, isLoading } = useCanvasPageCommit(
      contentId,
      group,
      quality,
      onReady
    );
    const [hoverZone, setHoverZone] = useState<TapZone | TapZoneVertical | null>(null);
    const [isIdle, setIsIdle] = useState(false);
    const idleTimerRef = useRef<number | null>(null);
    const enterEdgeRef = useRef(enterEdge);
    enterEdgeRef.current = enterEdge;

    useEffect(() => {
      return () => {
        if (idleTimerRef.current !== null) clearTimeout(idleTimerRef.current);
      };
    }, []);

    const rawDisplayedKey =
      displayedGroup.kind === 'pair'
        ? `${displayedGroup.right}-${displayedGroup.left}`
        : String(displayedGroup.page);
    const displayedKey = `${rawDisplayedKey}|${displayedQuality}`;

    useEffect(() => {
      if (zoomMode === 'fit') return;
      const el = contentRef?.current?.parentElement;
      if (!el) return;
      const left = direction === 'rtl' ? el.scrollWidth - el.clientWidth : 0;
      const top = enterEdgeRef.current === 'bottom' ? el.scrollHeight : 0;
      el.scrollTo(left, top);
    }, [displayedKey, zoomMode, contentRef, direction]);

    const spinnerLabel = formatPageLabel(orderPagesForDisplay(getGroupPages(group), direction));

    const cursor = viewerCursor({ zoomSource, isDragging, zoomLevel, hoverZone, isIdle, zoomMode });
    const overflowClass = containerOverflow === 'hidden' ? 'overflow-hidden' : 'overflow-auto';
    const alignClass =
      containerOverflow === 'hidden' || forceCenterY ? 'items-center' : 'items-start';
    const justifyClass =
      containerOverflow === 'hidden' || forceCenterX ? 'justify-center' : 'justify-start';
    const marginAutoClass =
      !forceCenterX && direction === 'rtl' && containerOverflow === 'auto' ? 'ml-auto' : '';

    const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const zone =
        direction === 'ttb'
          ? computeTapZoneVertical(e.clientY - rect.top, rect.height)
          : computeTapZone(e.clientX - rect.left, rect.width);
      setHoverZone(zone);
      if (isIdle) setIsIdle(false);
      if (idleTimerRef.current !== null) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => setIsIdle(true), IDLE_HIDE_MS);
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (!onDoubleTap) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const zone =
        direction === 'ttb'
          ? computeTapZoneVertical(e.clientY - rect.top, rect.height)
          : computeTapZone(e.clientX - rect.left, rect.width);
      if (zone === 'center') onDoubleTap();
    };

    return (
      <div
        ref={ref}
        className={`flex ${alignClass} ${justifyClass} ${overflowClass} touch-none bg-black select-none ${className ?? ''}`}
        style={{ cursor }}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => {
          setHoverZone(null);
          if (idleTimerRef.current !== null) {
            clearTimeout(idleTimerRef.current);
            idleTimerRef.current = null;
          }
        }}
        onDoubleClick={handleDoubleClick}
      >
        {isLoading && (
          <div className='absolute z-30 flex flex-col items-center gap-2 rounded-xl bg-on-art-scrim px-6 py-4 text-on-art-fg'>
            <BrandSpinner size={32} />
            <span className='text-sm tabular-nums'>
              {spinnerLabel} / {totalPages}
            </span>
          </div>
        )}
        <ViewerSlide
          contentId={contentId}
          group={displayedGroup}
          direction={direction}
          zoomMode={zoomMode}
          imageGap={imageGap}
          naturalSizes={naturalSizes}
          modeScale={resolveScale(displayedGroup)}
          quality={displayedQuality}
          zoomLevel={zoomLevel}
          panOffset={panOffset}
          contentRef={contentRef}
          alignClass={alignClass}
          justifyClass={justifyClass}
          marginAutoClass={marginAutoClass}
          imgRef={imgRef}
        />
      </div>
    );
  }
);
ViewerCanvas.displayName = 'ViewerCanvas';

import { useCallback, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';
import type { PageGroup } from '../../hooks/viewer/pageGrouping';
import type { ViewerZoomMode, PinchCenter, ViewerRotation } from '../../types/viewer';
import { useViewerSlideGestures } from '../../hooks/viewer/useViewerSlideGestures';

const SNAP_DURATION_MS = 250;
const RUBBER_BAND_FACTOR = 0.3;

interface Params {
  trackRef: RefObject<HTMLDivElement | null>;
  direction: 'ltr' | 'rtl' | 'ttb';
  prevGroup: PageGroup | null;
  nextGroup: PageGroup | null;
  containerWidth: number;
  containerHeight?: number;
  onPageChange: (dir: 'next' | 'prev') => void;
  onTap: (zone: 'left' | 'center' | 'right' | 'top' | 'bottom') => void;
  onCommitZoom?: (scale: number, center?: PinchCenter) => void;
  zoomMode: ViewerZoomMode;
  rotation?: ViewerRotation;
}

export function useViewerSlideTrackState({
  trackRef,
  direction,
  prevGroup,
  nextGroup,
  containerWidth,
  containerHeight = 0,
  onPageChange,
  onTap,
  onCommitZoom,
  zoomMode,
  rotation = 0
}: Params) {
  const axis = direction === 'ttb' ? 'vertical' : 'horizontal';
  const [translateDx, setTranslateDx] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [pinchScale, setPinchScale] = useState(1);
  const [pinchOrigin, setPinchOrigin] = useState<PinchCenter | null>(null);

  const handleCommit = useCallback(
    (dir: 'next' | 'prev') => {
      // RTL 横方向のみ prev/next を反転する。ttb は反転しない
      const actual =
        axis === 'horizontal' && direction === 'rtl' ? (dir === 'prev' ? 'next' : 'prev') : dir;
      if (actual === 'next' && nextGroup === null) {
        // 前進-端: 空スロットへのスライド画を出さず rubber-band からの戻りだけアニメして即時 pageChange。
        setIsAnimating(true);
        setTranslateDx(0);
        setTimeout(() => setIsAnimating(false), SNAP_DURATION_MS);
        onPageChange(actual);
        return;
      }
      const containerSize = axis === 'vertical' ? containerHeight : containerWidth;
      const targetDx = dir === 'prev' ? containerSize : -containerSize;
      setTranslateDx(targetDx);
      setIsAnimating(true);
      setTimeout(() => {
        setTranslateDx(0);
        setIsAnimating(false);
        onPageChange(actual);
      }, SNAP_DURATION_MS);
    },
    [axis, direction, containerWidth, containerHeight, onPageChange, nextGroup]
  );

  const handleCancel = useCallback(() => {
    setIsAnimating(true);
    setTranslateDx(0);
    setTimeout(() => setIsAnimating(false), SNAP_DURATION_MS);
  }, []);

  const handleDelta = useCallback(
    (delta: number) => {
      if (isAnimating) return;
      let clamped = delta;
      // 軸・方向に応じて端のラバーバンドを算出
      const atPosEnd =
        axis === 'vertical'
          ? prevGroup === null
          : direction === 'rtl'
            ? nextGroup === null
            : prevGroup === null;
      const atNegEnd =
        axis === 'vertical'
          ? nextGroup === null
          : direction === 'rtl'
            ? prevGroup === null
            : nextGroup === null;
      if (delta > 0 && atPosEnd) clamped = delta * RUBBER_BAND_FACTOR;
      else if (delta < 0 && atNegEnd) clamped = delta * RUBBER_BAND_FACTOR;
      setTranslateDx(clamped);
    },
    [isAnimating, prevGroup, nextGroup, direction, axis]
  );

  const handlePinchUpdate = useCallback(
    (scale: number, center: PinchCenter) => {
      // ピンチ開始時にアニメ中の translateDx を同期リセット（隣スロット露出を防ぐ）
      setTranslateDx(0);
      setIsAnimating(false);
      setPinchScale(scale);
      const el = trackRef.current;
      // viewport 座標 → inner div 座標へ変換（scroll オフセット加算）
      setPinchOrigin({
        x: center.x + (el?.scrollLeft ?? 0),
        y: center.y + (el?.scrollTop ?? 0)
      });
    },
    [trackRef]
  );
  const handlePinchCommit = useCallback(
    (scale: number, center: PinchCenter) => {
      setPinchScale(1);
      setPinchOrigin(null);
      // onCommitZoom には viewport 座標のまま渡す（handleCommitZoom の式は viewport 基準）
      onCommitZoom?.(scale, center);
    },
    [onCommitZoom]
  );

  const isFit = zoomMode === 'fit';

  // isFirst / isLast: コミット不可の端を示す
  // ttb: prevGroup=null → 先頭ページ（上スクロール不可）。下方向への advance は常に許可（isLast=false）
  // ltr: prevGroup=null → 先頭。nextGroup への advance は常に許可
  // rtl: isFirst=false（RTL の "先頭" は page 順では末尾のため常に送れる）、isLast=prevGroup===null
  const isFirst =
    axis === 'vertical' ? prevGroup === null : direction === 'rtl' ? false : prevGroup === null;
  const isLast = axis === 'vertical' ? false : direction === 'rtl' ? prevGroup === null : false;

  useViewerSlideGestures(trackRef, {
    onSlideDelta: handleDelta,
    onCommit: handleCommit,
    onCancel: handleCancel,
    onTap,
    onPinchUpdate: handlePinchUpdate,
    onPinchCommit: handlePinchCommit,
    containerWidth: containerWidth || 390,
    containerHeight: containerHeight || 844,
    axis,
    isFit,
    isFirst,
    isLast,
    rotation
  });

  // trackStyle: 軸に応じて translateX / translateY を使い分ける
  const trackStyle: CSSProperties = {
    transform:
      axis === 'vertical' ? `translateY(${translateDx}px)` : `translateX(${translateDx}px)`,
    transition: isAnimating ? `transform ${SNAP_DURATION_MS}ms ease-out` : 'none'
  };

  // スロットグループ: 軸・方向に応じて prev/next を解決する
  // ttb: prev=上スロット(上ページ), next=下スロット(下ページ)
  // ltr: prev=左スロット, next=右スロット
  // rtl: 左スロットがnext、右スロットがprev（RTL反転）
  const prevSlotGroup =
    axis === 'vertical' ? prevGroup : direction === 'rtl' ? nextGroup : prevGroup;
  const nextSlotGroup =
    axis === 'vertical' ? nextGroup : direction === 'rtl' ? prevGroup : nextGroup;

  return {
    translateDx,
    isAnimating,
    pinchScale,
    pinchOrigin,
    isFit,
    trackStyle,
    prevSlotGroup,
    nextSlotGroup,
    // 後方互換エイリアス（横方向呼び出し元が leftSlotGroup/rightSlotGroup を参照している間）
    get leftSlotGroup() {
      return prevSlotGroup;
    },
    get rightSlotGroup() {
      return nextSlotGroup;
    }
  };
}

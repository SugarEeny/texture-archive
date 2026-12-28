/**
 * 連続縦スクロールモードの DOM 操作・状態管理フック。
 *
 * 利用元: ViewerVerticalScroll
 * 依存: useVerticalScrollLayout / useContainerSize
 *
 * 注意:
 *   - offsets が確定した後に1回だけ初期ページへジャンプする（didMount パターン）
 *   - snapToPageRef を介して親（キーボード/タップハンドラ）にスナップ関数を公開する
 */
import { useRef, useMemo, useEffect, useLayoutEffect, useCallback, type RefObject } from 'react';
import type { ViewerZoomMode } from '../../types/viewer';
import {
  computePageHeight,
  buildCumulativeOffsets,
  pageAtScrollTop,
  computeScrollFraction,
  resolveRelativeTarget
} from './useVerticalScrollLayout';

const WINDOW_SIZE = 3;

export function useVerticalScrollCore({
  totalPages,
  currentPage,
  naturalSizes,
  zoomMode,
  modeScale,
  fitUpscale = false,
  imageGap,
  containerW,
  containerH,
  onPageChange,
  snapToPageRef,
  snapByRef,
  onCtrlWheel,
  onScrollFractionChange
}: {
  totalPages: number;
  currentPage: number;
  naturalSizes: Map<number, { width: number; height: number }>;
  zoomMode: ViewerZoomMode;
  modeScale: number;
  fitUpscale?: boolean;
  imageGap: number;
  containerW: number;
  containerH: number;
  onPageChange: (page: number) => void;
  snapToPageRef: RefObject<((page: number, behavior?: ScrollBehavior) => void) | null>;
  snapByRef?: RefObject<((delta: number, behavior?: ScrollBehavior) => void) | null>;
  onCtrlWheel?: (deltaY: number, anchor: { x: number; y: number }) => void;
  onScrollFractionChange?: (f: number) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const didMountRef = useRef(false);
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  const onCtrlWheelRef = useRef(onCtrlWheel);
  onCtrlWheelRef.current = onCtrlWheel;
  const onScrollFractionChangeRef = useRef(onScrollFractionChange);
  onScrollFractionChangeRef.current = onScrollFractionChange;
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

  const heights = useMemo(
    () =>
      Array.from({ length: totalPages }, (_, i) =>
        computePageHeight(
          i + 1,
          zoomMode,
          containerW,
          containerH,
          naturalSizes,
          modeScale,
          fitUpscale
        )
      ),
    [totalPages, zoomMode, containerW, containerH, naturalSizes, modeScale, fitUpscale]
  );

  const offsets = useMemo(() => buildCumulativeOffsets(heights, imageGap), [heights, imageGap]);

  const snapToPage = useCallback(
    (page: number, behavior: ScrollBehavior = 'smooth') => {
      const idx = Math.max(0, Math.min(page - 1, offsets.length - 1));
      scrollRef.current?.scrollTo({ top: offsets[idx], behavior });
    },
    [offsets]
  );

  useEffect(() => {
    snapToPageRef.current = snapToPage;
  }, [snapToPage, snapToPageRef]);

  const snapBy = useCallback(
    /**
     * ライブ scrollTop 基準で現在ページ + delta の絶対ページへスナップする。
     * behavior 省略時は 'instant'（連打の確実な累積を保証）。
     * アニメーション送りが必要な場合は 'smooth' を渡す（ただし高速連打では累積しない）。
     */
    (delta: number, behavior: ScrollBehavior = 'instant') => {
      const el = scrollRef.current;
      if (!el) return;
      const target = resolveRelativeTarget(el.scrollTop, offsets, delta, totalPages);
      snapToPage(target, behavior);
    },
    [offsets, totalPages, snapToPage]
  );

  useEffect(() => {
    if (snapByRef) snapByRef.current = snapBy;
  }, [snapBy, snapByRef]);

  // offsets 変化（拡大モード変更・リサイズ・naturalSizes 確定など）時に現在ページへ再スナップ。
  // offsets が変わると scrollTop(px) がページ境界からずれ、visibleRange 範囲外＝黒画面に
  // なる（スクロールするまで表示されない）のを防ぐ。初回マウントは下の useEffect が担当。
  // currentPage は ref 経由で参照（scroll 由来の currentPage 変化で再スナップが暴発しないよう）。
  useLayoutEffect(() => {
    if (!didMountRef.current) return;
    snapToPage(currentPageRef.current, 'instant');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offsets]);

  // コンテナサイズ確定後に1回だけ初期ページへジャンプ
  useEffect(() => {
    if (containerW === 0 && containerH === 0) return;
    if (didMountRef.current) return;
    didMountRef.current = true;
    snapToPage(currentPage, 'instant');
  }, [offsets]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let rafId: number;
    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const top = el.scrollTop;
        onPageChangeRef.current(pageAtScrollTop(top, offsets) + 1);
        onScrollFractionChangeRef.current?.(computeScrollFraction(top, offsets, totalPages));
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offsets]); // onPageChange・totalPages は ref 経由なので依存不要（setScrollFraction の再レンダーで effect が再実行されることを防ぐ）

  // Ctrl/Cmd+ホイールによるズームを非パッシブリスナーで横取りし、上下スクロールを抑制する
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && onCtrlWheelRef.current) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        onCtrlWheelRef.current(e.deltaY, { x: e.clientX - rect.left, y: e.clientY - rect.top });
      }
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, []);

  const visibleRange = {
    start: Math.max(0, currentPage - 1 - WINDOW_SIZE),
    end: Math.min(totalPages - 1, currentPage - 1 + WINDOW_SIZE)
  };

  return { scrollRef, heights, offsets, visibleRange };
}

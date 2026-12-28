/**
 * 責務: ページ送り（useDocumentPagination）と連続スクロール（useDocumentScroll）を
 *       設定に応じて選び、切替時に読書位置を引き継ぐ。消費側に共通の DocumentNavApi を渡す。
 * 利用元: useDocumentViewerOrchestrator
 * 依存: useDocumentPagination / useDocumentScroll / documentNav（共通契約）
 * 注意: フックは条件付きで呼べないため両方を常に呼び、使わない側は enabled: false で
 *       実測と操作を止める（描画側も片方しかマウントしない）。
 *       モード切替時は「切替前の anchorOffset」で新モードの gotoOffset を呼ぶ。
 *       退避は同一モードのレンダーでのみ行う（切替直後のレンダーで新モードの初期値に
 *       上書きされると位置が失われる）。
 */
import { useLayoutEffect, useRef } from 'react';
import type { DocumentModel } from '../../../utils/document/documentModel';
import type { DocumentWritingMode, FlowMeasure } from '../../../utils/document/domPageProbe';
import type { ScrollMeasure } from '../../../utils/document/domScrollMeasure';
import type { DocumentPageMode } from '../../../utils/document/viewerSettings';
import type { DocumentNavApi } from './documentNav';
import { useDocumentPagination, type DocumentPaginationApi } from './useDocumentPagination';
import { useDocumentScroll, type DocumentScrollApi } from './useDocumentScroll';

export interface DocumentNavOptions {
  model: DocumentModel | null;
  /** **フロー1枚分**の領域（見開きは半幅）。オーケストレータが算出する */
  viewport: { width: number; height: number } | null;
  writingMode: DocumentWritingMode;
  layoutKey: string;
  pageMode: DocumentPageMode;
  /** ページ送り1回で進むページ数（単ページ=1 / 見開き=2、既定 1）。連続スクロールでは無関係 */
  step?: 1 | 2;
  initialOffset?: number;
  gap?: number;
  /** コンテナ全幅（size.w）。縦書きスクロールの可視読書幅に使う（useDocumentScroll へ委譲） */
  containerWidth?: number;
  /** コンテナ全高（size.h）。横書きスクロールの可視読書高に使う（useDocumentScroll へ委譲） */
  containerHeight?: number;
  /** テスト用 */
  chunkChars?: number;
  flowMeasureFactory?: (mode: DocumentWritingMode) => FlowMeasure;
  scrollMeasureFactory?: (mode: DocumentWritingMode) => ScrollMeasure;
}

export interface DocumentNavResult {
  /** モードに依らず読書位置を扱える共通 API（消費側はこれだけを見る） */
  nav: DocumentNavApi;
  /** DocumentFlow の描画に必要（ページ送りモードのみ） */
  paged: DocumentPaginationApi;
  /** DocumentScrollFlow の描画に必要（スクロールモードのみ） */
  scroll: DocumentScrollApi;
  scrollMode: boolean;
}

export function useDocumentNav(options: DocumentNavOptions): DocumentNavResult {
  const { pageMode, model, viewport, writingMode, layoutKey, initialOffset, gap } = options;
  const scrollMode = pageMode === 'scroll';

  const paged = useDocumentPagination({
    model,
    viewport,
    writingMode,
    layoutKey,
    initialOffset,
    gap,
    step: options.step,
    enabled: !scrollMode,
    chunkChars: options.chunkChars,
    measureFactory: options.flowMeasureFactory
  });
  const scroll = useDocumentScroll({
    model,
    viewport,
    writingMode,
    layoutKey,
    initialOffset,
    enabled: scrollMode,
    containerWidth: options.containerWidth,
    containerHeight: options.containerHeight,
    chunkChars: options.chunkChars,
    measureFactory: options.scrollMeasureFactory
  });

  const nav: DocumentNavApi = scrollMode ? scroll : paged;

  const modeRef = useRef(pageMode);
  const lastOffsetRef = useRef(Math.max(0, initialOffset ?? 0));
  // 同一モードのレンダーでのみ現在位置を退避する（切替レンダーでは新モード側の初期値が入っている）
  if (modeRef.current === pageMode) lastOffsetRef.current = nav.anchorOffset;

  useLayoutEffect(() => {
    if (modeRef.current === pageMode) return;
    modeRef.current = pageMode;
    // 新モードは pendingOffset 経由で同じ位置へ復元する
    nav.gotoOffset(lastOffsetRef.current);
  }, [pageMode, nav]);

  return { nav, paged, scroll, scrollMode };
}

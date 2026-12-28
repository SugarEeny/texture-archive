/**
 * 責務: 文章ビューアーのページネーション状態管理。ドキュメントモデルをチャンク分割し、
 *       現在チャンクの multicol 実測（ページ数・オフセット↔ページ対応）と
 *       ページ送り / 任意オフセットへのジャンプを提供する。
 *       操作の単一情報源は nav = { chunkIndex, page }（＝ページ番号）であり、
 *       anchorOffset（現ページ先頭のグローバル文字オフセット）は実測から派生する保存用の値。
 * 利用元: useDocumentViewerOrchestrator（DocumentViewerBody）
 * 依存: utils/document の splitChunks / summarizePageCounts / firstOffsetOfPage / refAt /
 *       pageCountFromScrollExtent / isPageGridAligned / resolveReservedPage /
 *       createFlowMeasure・createPageProbe（DOM実測、measureFactory で注入可能）
 * 注意: **ページ送り（next/prev）は DOM 実測を一切呼ばない**。実測が失敗しても
 *       「保存位置の精度が落ちる」だけで操作不能にはならないこと（docs/lessons.md）。
 *       レイアウト変更（layoutKey / extent）時は anchorOffset を起点にページを取り直す。
 *       **nav.page の負値は「実測後に末尾から数えたページへ確定」の予約**（-1 = 最終ページ）。
 *       前チャンクへ戻るときページ数が未知なので prev() は page: localPage - step を置く
 *       （単ページの 0-1=-1 は見開きの 0-2=-2 の特殊ケース）。ここで推定値 pagesOf を使ってはならない:
 *       推定が外れると実測後に補正されず、間違ったページに着地したままになる。
 *       localPage の setState は useLayoutEffect 内で同期実行する（描画前にページ位置を確定するため意図的）。
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { splitChunks, type DocChunk } from '../../../utils/document/chunking';
import {
  createFlowMeasure,
  createPageProbe,
  type DocumentWritingMode,
  type FlowMeasure
} from '../../../utils/document/domPageProbe';
import type { DocumentModel } from '../../../utils/document/documentModel';
import { refAt, type PageRef } from '../../../utils/document/pageRefs';
import {
  DOCUMENT_PAGE_GAP,
  firstOffsetOfPage,
  isPageGridAligned,
  pageCountFromScrollExtent,
  resolveReservedPage
} from '../../../utils/document/paginationMeasure';
import { summarizePageCounts } from '../../../utils/document/pageSummary';
import { chunkIndexOf } from '../../../utils/document/scrollChunks';
import { logger } from '../../../utils/logger';
import type { DocumentNavApi } from './documentNav';

export interface DocumentPaginationOptions {
  model: DocumentModel | null;
  viewport: { width: number; height: number } | null;
  writingMode: DocumentWritingMode;
  /** フォント・行間・余白・ルビ・viewport 等レイアウト影響因子の直列化キー */
  layoutKey: string;
  initialOffset?: number;
  gap?: number;
  /** 連続スクロールモードのときは false。multicol の実測を止める（既定 true） */
  enabled?: boolean;
  /** ページ送り1回で進むページ数（単ページ=1 / 見開き=2、既定 1） */
  step?: 1 | 2;
  /** テスト用: チャンク文字数の上書き */
  chunkChars?: number;
  /** テスト用: DOM 実測アダプタの注入 */
  measureFactory?: (mode: DocumentWritingMode) => FlowMeasure;
}

export type { PageRef };

export interface DocumentPaginationApi extends DocumentNavApi {
  chunkIndex: number;
  localPage: number;
  /** 次ページが現在のチャンクに無い（＝隣ページが DOM に描画されていない）。スワイプ追従の可否に使う */
  atChunkEnd: boolean;
  /** 前ページが現在のチャンクに無い */
  atChunkStart: boolean;
  /**
   * 現在ページから delta ページ隣の所在（チャンク境界をまたぐ場合は隣接チャンクを指す）。文書外は null。
   * 見開きは中央(p, p+1) / 次(p+2, p+3) / 前(p-2, p-1) を先読み描画するため ±1..±3 を引く。
   */
  refAt: (delta: number) => PageRef | null;
  /**
   * 次/前スロットの先頭ページの所在（= refAt(±step)）。文書端では null。
   * DocumentPageTrack が隣スロットに先読み描画してスワイプでスライドさせるのに使う。
   */
  nextRef: PageRef | null;
  prevRef: PageRef | null;
  flowRef: (el: HTMLDivElement | null) => void;
}

interface NavPos {
  chunkIndex: number;
  page: number;
}

export function useDocumentPagination(options: DocumentPaginationOptions): DocumentPaginationApi {
  const {
    model,
    viewport,
    writingMode,
    layoutKey,
    gap = DOCUMENT_PAGE_GAP,
    enabled = true,
    step = 1
  } = options;

  const chunks = useMemo(
    () => (model ? splitChunks(model.blocks, options.chunkChars) : []),
    [model, options.chunkChars]
  );
  const maxOffset = model ? Math.max(0, model.totalLength - 1) : 0;
  const clampOffset = useCallback(
    (offset: number) => Math.max(0, Math.min(offset, maxOffset)),
    [maxOffset]
  );

  const initial = Math.max(0, options.initialOffset ?? 0);
  const [nav, setNav] = useState<NavPos>({ chunkIndex: 0, page: 0 });
  const [anchorOffset, setAnchorOffset] = useState(initial);
  // ジャンプ要求（初期位置の復元もこの経路）。レイアウト実測後にページへ変換して消費する
  const [pendingOffset, setPendingOffset] = useState<number | null>(initial);
  const [flowEl, setFlowEl] = useState<HTMLDivElement | null>(null);
  const [, setMeasureVersion] = useState(0);

  // ジャンプ保留中は「その位置のチャンク」を描画する（model 到着前に nav を確定できないため）
  const chunkIndex =
    pendingOffset !== null ? chunkIndexOf(chunks, clampOffset(pendingOffset)) : nav.chunkIndex;
  const chunk: DocChunk | undefined = chunks[chunkIndex];

  const measure = useMemo(
    () => (options.measureFactory ?? createFlowMeasure)(writingMode),
    [writingMode, options.measureFactory]
  );
  const extent = viewport ? (writingMode === 'horizontal' ? viewport.width : viewport.height) : 0;

  // レイアウトキー・モデル・extent が変わったら実測キャッシュを丸ごと作り直す。
  // 依存は「キャッシュ無効化トリガー」であり factory 本体では読まないため意図的
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pageCounts = useMemo(() => new Map<number, number>(), [model, layoutKey, extent]);

  // レイアウト変更検知と anchorOffset の参照は effect 依存に含めない（再実測ループを避ける）
  const layoutRef = useRef<string | null>(null);
  const anchorRef = useRef(anchorOffset);
  anchorRef.current = anchorOffset;

  useLayoutEffect(() => {
    // 再マウント直後の 1 コミットだけ古い要素が残ることがあるため接続状態を確認する
    if (!enabled || !flowEl?.isConnected || !chunk || extent <= 0) return;
    const geo = { extent, gap };
    const scrollExtent = measure.scrollExtent(flowEl);
    const pages = pageCountFromScrollExtent(scrollExtent, geo);
    if (!isPageGridAligned(scrollExtent, geo)) {
      logger.warn('documentPagination', 'multicol のページ格子が崩れています', {
        scrollExtent,
        extent,
        gap,
        writingMode
      });
    }
    const prevPages = pageCounts.get(chunkIndex);
    pageCounts.set(chunkIndex, pages);
    const probe = createPageProbe(flowEl, measure, geo);

    // レイアウト条件が変わったら現在の保存位置（anchorOffset）からページを取り直す
    const layoutChanged = layoutRef.current !== null && layoutRef.current !== layoutKey;
    layoutRef.current = layoutKey;
    const target =
      pendingOffset !== null
        ? clampOffset(pendingOffset)
        : layoutChanged
          ? anchorRef.current
          : null;

    // 描画前にページ位置を確定させるため同期 setState（意図的、冒頭 JSDoc 参照）
    if (target !== null) {
      const page = Math.max(0, Math.min(probe(target), pages - 1));
      if (page !== nav.page || chunkIndex !== nav.chunkIndex) setNav({ chunkIndex, page });
      setAnchorOffset(target);
      if (pendingOffset !== null) setPendingOffset(null);
    } else {
      const page = resolveReservedPage(nav.page, pages);
      if (page !== nav.page) setNav({ chunkIndex, page });
      // 実測に失敗したら保存位置を据え置く（ページ送り自体は既に完了している）
      const offset = firstOffsetOfPage(page, chunk, probe);
      if (offset !== null) setAnchorOffset(offset);
    }
    if (prevPages !== pages) setMeasureVersion((v) => v + 1);
  }, [
    enabled,
    flowEl,
    chunk,
    chunkIndex,
    nav.chunkIndex,
    nav.page,
    pendingOffset,
    clampOffset,
    layoutKey,
    measure,
    extent,
    gap,
    pageCounts,
    writingMode
  ]);

  const summary = useMemo(
    () => summarizePageCounts(chunks, pageCounts),
    // pageCounts は破壊的更新のため size と現在ページを再計算トリガーに含める
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chunks, pageCounts, pageCounts.size, nav.page]
  );

  const currentPages = pageCounts.get(chunkIndex) ?? 1;
  const localPage = Math.max(0, nav.page);

  // ページ送りは実測を呼ばない（実測が壊れても操作不能にしない）
  const next = () => {
    if (!chunk) return;
    // currentPages は現在チャンクの実測値なので、溢れ量（0 か 1）は推定に依存しない。
    // 次チャンクにそのページが無ければ実測後に resolveReservedPage がクランプする
    const page = localPage + step;
    if (page < currentPages) setNav({ chunkIndex, page });
    else if (chunkIndex + 1 < chunks.length)
      setNav({ chunkIndex: chunkIndex + 1, page: page - currentPages });
  };

  const prev = () => {
    if (!chunk) return;
    // 負値は「末尾から数えたページ」の予約。前チャンクのページ数を推定で埋めてはいけない（冒頭 JSDoc 参照）
    const page = localPage - step;
    if (page >= 0) setNav({ chunkIndex, page });
    else if (chunkIndex > 0) setNav({ chunkIndex: chunkIndex - 1, page });
  };

  const gotoOffset = useCallback(
    (offset: number) => setPendingOffset(clampOffset(offset)),
    [clampOffset]
  );

  const flowRef = useCallback((el: HTMLDivElement | null) => setFlowEl(el), []);

  // 隣接チャンクのページ数（実測が無ければ summary の推定）。現在チャンクだけは実測値を使う
  const pagesOf = (i: number) => Math.max(1, summary.pagesBefore(i + 1) - summary.pagesBefore(i));
  const pagesAt = (i: number) => (i === chunkIndex ? currentPages : pagesOf(i));
  // 先読み描画用なので推定で構わない（外れても隣ページの見た目がずれるだけ。実測後に取り直される）
  const pageRefAt = (delta: number): PageRef | null =>
    chunk ? refAt({ chunkIndex, page: localPage }, delta, chunks.length, pagesAt) : null;

  return {
    refAt: pageRefAt,
    anchorOffset,
    chunks,
    chunkIndex,
    localPage,
    globalPage: summary.pagesBefore(chunkIndex) + localPage + 1,
    totalPages: chunks.length === 0 ? 0 : summary.totalPages,
    isTotalExact: summary.isExact,
    // 端の判定は「送れるか」で決める（見開きは step=2 なので最終ページを跨いで止まる）
    atStart: chunkIndex === 0 && localPage - step < 0,
    atEnd:
      chunks.length > 0 && chunkIndex === chunks.length - 1 && localPage + step >= currentPages,
    atChunkEnd: localPage >= currentPages - 1,
    atChunkStart: localPage === 0,
    nextRef: pageRefAt(step),
    prevRef: pageRefAt(-step),
    next,
    prev,
    gotoOffset,
    flowRef
  };
}

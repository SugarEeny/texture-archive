/**
 * 責務: 文章ビューアーの連続スクロールモード。本文チャンクを端から継ぎ足しながら
 *       1本のスクロール領域に流し、スクロール位置 ↔ 読書位置（グローバル文字オフセット）を
 *       相互変換する。横書きは縦スクロール / 縦書きは横スクロール。
 * 利用元: useDocumentNav（ページ送りモードの useDocumentPagination と排他で選択される）
 * 依存: utils/document の splitChunks / scrollChunks（マウント範囲）/ scrollSummary（ページ数推定）/
 *       domScrollMeasure（DOM 実測。measureFactory で注入可能）
 * 注意: スクロール座標の符号は readingScroll.ts に閉じ込めてあり、このフックは scrollLeft /
 *       scrollTop に直接触らない（縦書き vertical-rl の scrollLeft は負値）。
 *       チャンクは継ぎ足すだけで外さない（外すと prepend と同じ位置補正が往復で必要になり
 *       誤差が累積し、しおりハイライトと選択も壊れる）。
 *       prepend の直後は「増えた分だけ読み進み量を足す」補正が要る。スクロールコンテナには
 *       overflow-anchor: none を必ず付けること（ブラウザのスクロールアンカリングと二重補正になる）。
 *       操作（next/prev/gotoOffset）は実測が失敗しても死なせない（useDocumentPagination と同じ方針）。
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { splitChunks, type DocChunk } from '../../../utils/document/chunking';
import type { DocumentModel } from '../../../utils/document/documentModel';
import type { DocumentWritingMode } from '../../../utils/document/domPageProbe';
import { createScrollMeasure, type ScrollMeasure } from '../../../utils/document/domScrollMeasure';
import {
  chunkIndexOf,
  mountRangeFor,
  nextMountAction,
  resetMountFor,
  type MountRange
} from '../../../utils/document/scrollChunks';
import { scrollPageNumbers, summarizeChunkExtents } from '../../../utils/document/scrollSummary';
import type { DocumentNavApi } from './documentNav';

/** next/prev の1回で進む量（1画面ぶん送ると行が飛ぶため少し重ねる） */
const SCREEN_STEP_RATIO = 0.9;

export interface DocumentScrollOptions {
  model: DocumentModel | null;
  viewport: { width: number; height: number } | null;
  writingMode: DocumentWritingMode;
  layoutKey: string;
  initialOffset?: number;
  /** ページ送りモードのときは false。実測もスクロール操作も止める */
  enabled: boolean;
  /**
   * コンテナ全幅（pageMargin を引かない実測幅 = size.w）。縦書き（横スクロール）は本文箱を
   * 全幅にするため、可視読書幅もこれに一致する。未指定なら viewport.width にフォールバック。
   */
  containerWidth?: number;
  /**
   * コンテナ全高（= size.h）。横書き（縦スクロール）は本文箱を全高にするため、可視読書高も
   * これに一致する。未指定なら viewport.height にフォールバック。
   */
  containerHeight?: number;
  /** テスト用: チャンク文字数の上書き */
  chunkChars?: number;
  /** テスト用: DOM 実測アダプタの注入 */
  measureFactory?: (mode: DocumentWritingMode) => ScrollMeasure;
}

export interface DocumentScrollApi extends DocumentNavApi {
  /** DOM に載せるチャンクの範囲（両端を含む） */
  mount: MountRange;
  scrollRef: (el: HTMLDivElement | null) => void;
  /** ホイール等からの相対スクロール（読み進み方向が正） */
  scrollByReading: (delta: number) => void;
}

export function useDocumentScroll(options: DocumentScrollOptions): DocumentScrollApi {
  const { model, viewport, writingMode, layoutKey, enabled } = options;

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
  const [mountState, setMountState] = useState<MountRange>(() => resetMountFor(0));
  const [anchorOffset, setAnchorOffset] = useState(initial);
  const [scroll, setScroll] = useState({ pos: 0, max: 0 });
  // ジャンプ要求（初期位置の復元もこの経路）。実測後にスクロール位置へ変換して消費する
  const [pendingOffset, setPendingOffset] = useState<number | null>(initial);
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const [measureVersion, setMeasureVersion] = useState(0);

  const measure = useMemo(
    () => (options.measureFactory ?? createScrollMeasure)(writingMode),
    [writingMode, options.measureFactory]
  );
  // スクロール方向の1画面サイズ（横書き=高さ / 縦書き=幅。ページ送りとは軸が逆）。
  // 本文箱はスクロール軸を全幅にする（DocumentScrollFlow）ため、可視読書サイズもコンテナ全幅に
  // 合わせる（viewport のままだと総ページ推定が pageMargin×2 ぶん過大になる）
  const viewportExtent = viewport
    ? writingMode === 'horizontal'
      ? (options.containerHeight ?? viewport.height)
      : (options.containerWidth ?? viewport.width)
    : 0;

  // ジャンプ保留中は「その位置のチャンク」を必ず載せる（載っていなければ載せ替える）
  const targetChunk =
    pendingOffset !== null ? chunkIndexOf(chunks, clampOffset(pendingOffset)) : null;
  const mount = targetChunk !== null ? mountRangeFor(mountState, targetChunk) : mountState;

  // レイアウトキー・モデル・1画面サイズが変わったら実測キャッシュを丸ごと作り直す
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const extents = useMemo(() => new Map<number, number>(), [model, layoutKey, viewportExtent]);

  const scrollElRef = useRef<HTMLDivElement | null>(null);
  scrollElRef.current = scrollEl;
  const anchorRef = useRef(anchorOffset);
  anchorRef.current = anchorOffset;
  const mountRef = useRef(mount);
  mountRef.current = mount;
  const chunkCountRef = useRef(chunks.length);
  chunkCountRef.current = chunks.length;
  const layoutRef = useRef<string | null>(null);
  /** prepend 直前のスクロール状態。継ぎ足し後の位置補正に使う */
  const prependRef = useRef<{ prevScrollExtent: number; prevPos: number } | null>(null);
  /** 1レイアウトにつき1チャンクだけ動かすためのガード */
  const mountBusyRef = useRef(false);
  /** next/prev 連打の取りこぼしを防ぐ累積ターゲット（smooth スクロール中は未到達） */
  const targetRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (!enabled || !scrollEl?.isConnected || chunks.length === 0 || viewportExtent <= 0) return;

    // 描画前にマウント範囲を確定させるため同期 setState（意図的、冒頭 JSDoc 参照）
    if (mount !== mountState) setMountState(mount);

    const measured = measure.chunkExtents(scrollEl);
    let extentsChanged = false;
    for (const [index, px] of measured) {
      if (extents.get(index) !== px) {
        extents.set(index, px);
        extentsChanged = true;
      }
    }

    // prepend 直後: 前に入ったチャンクの分だけ読み進み量を足し、見えている位置を保つ
    const prepend = prependRef.current;
    if (prepend) {
      prependRef.current = null;
      const grew = measure.box(scrollEl).scrollExtent - prepend.prevScrollExtent;
      measure.setReadingPos(scrollEl, prepend.prevPos + grew);
    }

    // レイアウト条件が変わったら現在の読書位置へ再アンカーする（フォント変更等）
    const layoutChanged = layoutRef.current !== null && layoutRef.current !== layoutKey;
    layoutRef.current = layoutKey;
    const target =
      pendingOffset !== null
        ? clampOffset(pendingOffset)
        : layoutChanged
          ? anchorRef.current
          : null;

    if (target !== null) {
      // 文書先頭（offset 0）は読み進み量 0 に置く。box の先頭 paddingBlock（leading 余白）を見せる
      // ため（border 基準の readingDistanceOf は先頭ブロックを padding のぶん過大に測るため直接 0）。
      // 実測できなければスクロール位置は据え置く（読書位置の精度が落ちるだけ）
      const distance = target === 0 ? 0 : measure.readingDistanceOf(scrollEl, target);
      if (distance !== null) measure.setReadingPos(scrollEl, distance);
      targetRef.current = null;
      setAnchorOffset(target);
      if (pendingOffset !== null) setPendingOffset(null);
    }

    const box = measure.box(scrollEl);
    setScroll({ pos: box.pos, max: box.max });
    mountBusyRef.current = false;
    if (extentsChanged) setMeasureVersion(v => v + 1);
  }, [
    enabled,
    scrollEl,
    chunks.length,
    mount,
    mountState,
    pendingOffset,
    clampOffset,
    layoutKey,
    measure,
    extents,
    viewportExtent
  ]);

  useEffect(() => {
    if (!enabled || !scrollEl) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const el = scrollElRef.current;
        if (!el?.isConnected) return;
        const box = measure.box(el);
        if (targetRef.current !== null && Math.abs(box.pos - targetRef.current) < 2) {
          targetRef.current = null;
        }
        setScroll({ pos: box.pos, max: box.max });
        const offset = measure.offsetAtLeadingEdge(el);
        if (offset !== null) setAnchorOffset(clampOffset(offset));

        if (mountBusyRef.current) return;
        const action = nextMountAction(mountRef.current, chunkCountRef.current, box);
        if (action === 'append') {
          mountBusyRef.current = true;
          setMountState(m => ({ ...m, end: m.end + 1 }));
        } else if (action === 'prepend') {
          mountBusyRef.current = true;
          prependRef.current = { prevScrollExtent: box.scrollExtent, prevPos: box.pos };
          setMountState(m => ({ ...m, start: m.start - 1 }));
        }
      });
    };
    scrollEl.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scrollEl.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [enabled, scrollEl, measure, clampOffset]);

  const summary = useMemo(
    () => summarizeChunkExtents(chunks, extents, viewportExtent),
    // extents は破壊的更新のため実測の版数を再計算トリガーに含める
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chunks, extents, measureVersion, viewportExtent]
  );
  const pages = scrollPageNumbers(
    summary.extentBefore(mount.start) + scroll.pos,
    summary.totalExtent,
    viewportExtent
  );

  // スクロール操作は実測結果に依存しない（実測が壊れても操作不能にしない）
  const scrollByReading = useCallback(
    (delta: number, smooth = false) => {
      const el = scrollElRef.current;
      if (!enabled || !el) return;
      const box = measure.box(el);
      const base = targetRef.current ?? box.pos;
      const target = Math.max(0, Math.min(base + delta, box.max));
      targetRef.current = target;
      measure.setReadingPos(el, target, smooth);
    },
    [enabled, measure]
  );

  const stepScreen = (dir: 1 | -1) => {
    const el = scrollElRef.current;
    if (!el) return;
    scrollByReading(dir * measure.box(el).clientExtent * SCREEN_STEP_RATIO, true);
  };

  const gotoOffset = useCallback(
    (offset: number) => setPendingOffset(clampOffset(offset)),
    [clampOffset]
  );

  const scrollRef = useCallback((el: HTMLDivElement | null) => setScrollEl(el), []);

  const chunkList: DocChunk[] = chunks;
  return {
    anchorOffset,
    chunks: chunkList,
    globalPage: pages.globalPage,
    totalPages: chunks.length === 0 ? 0 : pages.totalPages,
    isTotalExact: summary.isExact,
    atStart: mount.start === 0 && scroll.pos <= 0,
    atEnd: chunks.length > 0 && mount.end === chunks.length - 1 && scroll.pos >= scroll.max - 1,
    next: () => stepScreen(1),
    prev: () => stepScreen(-1),
    gotoOffset,
    mount,
    scrollRef,
    scrollByReading
  };
}

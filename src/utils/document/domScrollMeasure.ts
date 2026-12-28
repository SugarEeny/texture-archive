// 連続スクロールモードの DOM 実測アダプタ（domPageProbe.ts の scroll 版）。
//
// レイアウトと scrollLeft の符号に依存するため vitest では検証せず、フック側は
// この ScrollMeasure インターフェースを注入可能にしてロジックをテストする
// （実測はブラウザ実機で確認。docs/lessons.md）。
// 座標の符号は readingScroll.ts に閉じ込め、ここでは「読み進み量」だけを扱う。

import { anchorRect, type DocumentWritingMode } from './domPageProbe';
import { globalOffsetOf, resolveDomAnchor } from './domOffsets';
import {
  readingAxisOf,
  readingDistanceFromRects,
  toNativePos,
  toReadingBox,
  type ReadingAxis,
  type ReadingBox,
  type RtlScrollModel
} from './readingScroll';

/** 可視領域の角ちょうどを突くと隣の要素を拾うことがあるため少しだけ内側を測る */
const PROBE_INSET_PX = 2;

export interface ScrollMeasure {
  box(scrollEl: HTMLElement): ReadingBox;
  setReadingPos(scrollEl: HTMLElement, pos: number, smooth?: boolean): void;
  /** グローバルオフセットのコンテンツ先頭からの読み進み距離。解決不能なら null */
  readingDistanceOf(scrollEl: HTMLElement, offset: number): number | null;
  /** 可視領域の先頭（最初に読む文字）のグローバルオフセット。解決不能なら null */
  offsetAtLeadingEdge(scrollEl: HTMLElement): number | null;
  /** マウント中の各チャンクの読み進み方向サイズ（chunkIndex → px） */
  chunkExtents(scrollEl: HTMLElement): Map<number, number>;
}

/**
 * RTL コンテナの scrollLeft 座標系を実測で判定する。
 * 現行ブラウザは全て 'negative' だが、決め打ちすると将来の実装変更で静かに壊れる。
 */
export function detectRtlScrollModel(el: HTMLElement): RtlScrollModel {
  if (el.scrollLeft > 0) return 'reverse';
  const original = el.scrollLeft;
  el.scrollLeft = -1;
  const model: RtlScrollModel = el.scrollLeft < 0 ? 'negative' : 'default';
  el.scrollLeft = original;
  return model;
}

type CaretHit = { node: Node; offset: number };

/** caretPositionFromPoint（標準）と caretRangeFromPoint（Safari）の差を吸収する */
function caretAt(doc: Document, x: number, y: number): CaretHit | null {
  const d = doc as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (typeof d.caretPositionFromPoint === 'function') {
    const pos = d.caretPositionFromPoint(x, y);
    return pos ? { node: pos.offsetNode, offset: pos.offset } : null;
  }
  if (typeof d.caretRangeFromPoint === 'function') {
    const range = d.caretRangeFromPoint(x, y);
    return range ? { node: range.startContainer, offset: range.startOffset } : null;
  }
  return null;
}

export function createScrollMeasure(mode: DocumentWritingMode): ScrollMeasure {
  // 縦書きの RTL モデルは実コンテナでしか判定できないので初回アクセス時に解決する
  let axis: ReadingAxis | null = mode === 'horizontal' ? readingAxisOf(mode, 'negative') : null;
  const axisOf = (el: HTMLElement): ReadingAxis =>
    (axis ??= readingAxisOf(mode, detectRtlScrollModel(el)));

  const nativeBox = (el: HTMLElement) =>
    mode === 'horizontal'
      ? { nativePos: el.scrollTop, scrollExtent: el.scrollHeight, clientExtent: el.clientHeight }
      : { nativePos: el.scrollLeft, scrollExtent: el.scrollWidth, clientExtent: el.clientWidth };

  const box = (el: HTMLElement): ReadingBox => toReadingBox(nativeBox(el), axisOf(el));

  /** caret が使えないときの保険。可視領域の先頭以降にある最初のブロックを二分探索で拾う */
  const firstVisibleBlockOffset = (el: HTMLElement): number | null => {
    const blocks = el.querySelectorAll<HTMLElement>('[data-doc-offset]');
    if (blocks.length === 0) return null;
    const base = el.getBoundingClientRect();
    const a = axisOf(el);
    // ブロックの読み進み距離は DOM 順に単調非減少（単一の連続フローのため）
    const leadOf = (b: HTMLElement): number => {
      const r = b.getBoundingClientRect();
      return a.kind === 'block-y' ? r.top - base.top : base.right - r.right;
    };
    let lo = 0;
    let hi = blocks.length - 1;
    let found = blocks.length - 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (leadOf(blocks[mid]) >= 0) {
        found = mid;
        hi = mid - 1;
      } else lo = mid + 1;
    }
    return Number(blocks[found].dataset.docOffset);
  };

  return {
    box,

    setReadingPos: (el, pos, smooth) => {
      const a = axisOf(el);
      const native = toNativePos(pos, nativeBox(el), a);
      const behavior: ScrollBehavior = smooth ? 'smooth' : 'auto';
      if (a.kind === 'block-y') el.scrollTo({ top: native, behavior });
      else el.scrollTo({ left: native, behavior });
    },

    readingDistanceOf: (el, offset) => {
      const anchor = resolveDomAnchor(el, offset);
      if (!anchor) return null;
      const rect = anchorRect(anchor);
      if (!rect) return null;
      return readingDistanceFromRects(rect, el.getBoundingClientRect(), box(el).pos, axisOf(el));
    },

    offsetAtLeadingEdge: el => {
      const a = axisOf(el);
      const r = el.getBoundingClientRect();
      const x = a.kind === 'block-y' ? r.left + PROBE_INSET_PX : r.right - PROBE_INSET_PX;
      const caret = caretAt(el.ownerDocument, x, r.top + PROBE_INSET_PX);
      if (caret) {
        const offset = globalOffsetOf(el, caret.node, caret.offset);
        if (offset !== null) return offset;
      }
      // caret が段落の隙間やルビに当たった場合はブロック単位の精度へ落とす
      return firstVisibleBlockOffset(el);
    },

    chunkExtents: el => {
      const a = axisOf(el);
      const extents = new Map<number, number>();
      for (const chunkEl of el.querySelectorAll<HTMLElement>('[data-doc-chunk]')) {
        const index = Number(chunkEl.dataset.docChunk);
        extents.set(index, a.kind === 'block-y' ? chunkEl.offsetHeight : chunkEl.offsetWidth);
      }
      return extents;
    }
  };
}

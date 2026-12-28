// DOM 実測アダプタ。Range / 要素の矩形からオフセットの進行方向座標を得る。
// レイアウトに依存するため vitest では検証せず、フック側はこのインターフェースを
// 注入可能にしてロジックをテストする（実測はブラウザ実機で確認）。

import { resolveDomAnchor, type DomAnchor } from './domOffsets';
import { pageIndexFromPosition, type PageGeometry } from './paginationMeasure';

export type DocumentWritingMode = 'horizontal' | 'vertical';

export interface FlowMeasure {
  /** multicol コンテナの進行方向 scroll 全長（横=scrollWidth / 縦=scrollHeight） */
  scrollExtent(flowEl: HTMLElement): number;
  /** グローバルオフセットの進行方向座標（フロー原点基準）。解決不能なら null */
  offsetPosition(flowEl: HTMLElement, offset: number): number | null;
}

/**
 * アンカーの矩形を得る。
 * - 要素アンカー（空行段落 / 改ページ / 挿絵）は要素の矩形をそのまま使う
 * - テキストアンカーは **必ず1文字分の幅を持つ Range** で測る。collapsed Range は
 *   getClientRects() が空を返し、getBoundingClientRect() も 0 を返すブラウザがあるため
 *   （ブロック末尾クランプ時に position=0 に化けてページ判定が壊れる）
 */
export function anchorRect(anchor: DomAnchor): DOMRect | null {
  if (anchor.kind === 'element') return anchor.el.getBoundingClientRect();
  const { node, offset } = anchor;
  const len = node.data.length;
  if (len === 0) return node.parentElement?.getBoundingClientRect() ?? null;
  const start = Math.min(offset, len - 1);
  const range = node.ownerDocument.createRange();
  range.setStart(node, start);
  range.setEnd(node, start + 1);
  return range.getClientRects()[0] ?? range.getBoundingClientRect();
}

export function createFlowMeasure(mode: DocumentWritingMode): FlowMeasure {
  return {
    scrollExtent: el => (mode === 'horizontal' ? el.scrollWidth : el.scrollHeight),
    offsetPosition: (el, offset) => {
      const anchor = resolveDomAnchor(el, offset);
      if (!anchor) return null;
      const rect = anchorRect(anchor);
      if (!rect) return null;
      // transform はフロー要素と文字矩形の双方に等しく掛かるため差分は不変
      const base = el.getBoundingClientRect();
      return mode === 'horizontal' ? rect.left - base.left : rect.top - base.top;
    }
  };
}

/** オフセット→ローカルページの probe（firstOffsetOfPage の注入用） */
export function createPageProbe(
  flowEl: HTMLElement,
  measure: FlowMeasure,
  geo: PageGeometry
): (offset: number) => number {
  return offset => {
    const pos = measure.offsetPosition(flowEl, offset);
    return pos === null ? 0 : pageIndexFromPosition(pos, geo);
  };
}

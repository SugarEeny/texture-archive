// DOM ↔ グローバル文字オフセット変換
//
// レンダラは各ブロック要素に data-doc-offset（ブロック開始のグローバルオフセット）を
// 付与する契約。ルビの読み（rt/rp）はオフセット空間に含まれないためスキップする。
// レイアウト非依存（getBoundingClientRect 等を使わない）なので jsdom でテスト可能。

export interface DomPoint {
  node: Text;
  offset: number;
}

/**
 * オフセットの解決結果。空行段落・改ページ・挿絵のようにテキストノードを持たないブロックは
 * 矩形測定の起点として要素そのものを返す（text しか返せないと probe が測定不能になり、
 * ページ送りの二分探索が壊れる。docs/lessons.md 参照）。
 */
export type DomAnchor =
  | { kind: 'text'; node: Text; offset: number }
  | { kind: 'element'; el: HTMLElement };

const SKIP_TAGS = new Set(['RT', 'RP']);

function isInsideSkipped(node: Node, boundary: Element): boolean {
  for (let el = node.parentElement; el && el !== boundary; el = el.parentElement) {
    if (SKIP_TAGS.has(el.tagName)) return true;
  }
  return false;
}

function textNodesOf(blockEl: Element): Text[] {
  const doc = blockEl.ownerDocument;
  const walker = doc.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!isInsideSkipped(n, blockEl)) nodes.push(n as Text);
  }
  return nodes;
}

function blockElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-doc-offset]'));
}

/**
 * グローバルオフセットを DOM 上の測定点へ解決する。
 * ブロック区切り（\n）位置や範囲超過は直前ブロック末尾にクランプ。ブロックが無ければ null。
 * テキストノードを持たないブロックは要素アンカーを返す。
 */
export function resolveDomAnchor(container: HTMLElement, globalOffset: number): DomAnchor | null {
  const blocks = blockElements(container);
  if (blocks.length === 0) return null;

  // 対象ブロック: data-doc-offset <= globalOffset を満たす最後の要素（二分探索）
  let lo = 0;
  let hi = blocks.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (Number(blocks[mid].dataset.docOffset) <= globalOffset) lo = mid;
    else hi = mid - 1;
  }
  const blockEl = blocks[lo];
  let local = Math.max(0, globalOffset - Number(blockEl.dataset.docOffset));

  const texts = textNodesOf(blockEl);
  if (texts.length === 0) return { kind: 'element', el: blockEl };
  for (const node of texts) {
    const len = node.data.length;
    if (local < len) return { kind: 'text', node, offset: local };
    local -= len;
  }
  const last = texts[texts.length - 1];
  return { kind: 'text', node: last, offset: last.data.length };
}

/**
 * グローバルオフセットを (テキストノード, ノード内位置) に解決する。
 * テキストノードを持たないブロックは null（Range を張れないため）。
 * ハイライト・選択のように Text ノードが必須の用途向け。
 */
export function resolveDomPoint(container: HTMLElement, globalOffset: number): DomPoint | null {
  const anchor = resolveDomAnchor(container, globalOffset);
  return anchor?.kind === 'text' ? { node: anchor.node, offset: anchor.offset } : null;
}

/**
 * (ノード, ノード内位置) をグローバルオフセットへ逆変換する。
 * rt/rp 内やブロック外のノードはオフセット空間に存在しないため null。
 */
export function globalOffsetOf(container: HTMLElement, node: Node, nodeOffset: number): number | null {
  const blockEl = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(
    '[data-doc-offset]'
  );
  if (!blockEl || !container.contains(blockEl)) return null;
  if (isInsideSkipped(node, blockEl)) return null;

  let local = 0;
  for (const text of textNodesOf(blockEl)) {
    if (text === node) return Number(blockEl.dataset.docOffset) + local + nodeOffset;
    local += text.data.length;
  }
  // node が要素（例: ブロック要素そのもの）の場合は先頭扱い
  return Number(blockEl.dataset.docOffset);
}

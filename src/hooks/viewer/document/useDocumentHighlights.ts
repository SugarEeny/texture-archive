/**
 * 責務: しおり範囲・検索アクティブヒットを CSS Custom Highlight API で本文にハイライト表示する。
 *       DOM を分割せず Range を登録するだけなので描画に干渉しない。
 * 利用元: useDocumentViewerOrchestrator（DocumentViewerBody）
 * 依存: domOffsets.resolveDomPoint（オフセット→DOM点）
 * 注意: 'highlights' in CSS で feature-detect し、非対応環境（Firefox 旧版等）は no-op。
 *       ハイライト非表示でもしおり追加・一覧・ジャンプは動作する（機能低下のみ）。
 *       登録名: doc-bookmark（しおり範囲）/ doc-search-active（検索アクティブヒット）。
 *
 *       **コンテナは RefObject でなく要素そのものを受け取る**（オーケストレータの containerEl）。
 *       本文コンテナは model のロード完了後にマウントされるため、RefObject を effect の依存に
 *       すると参照が不変ゆえ初回 null のまま二度と再実行されず、ハイライトが一度も登録されない
 *       （swipe / wheel と同じ理由。docs/lessons.md 参照）。イベント購読側（useDocumentSelection）は
 *       document に張って発火時に ref を読むため RefObject のままでよい。
 *
 *       **epoch は「描画されている本文が変わった」ことを知らせる再登録トリガー**。Range は live な
 *       ので境界ノードが DOM から外れると親へ潰れて空になる＝何も描かれなくなる。ページ送り・
 *       チャンク移動・見開き2ページ目のマウント（実測完了後に初めて現れる）で本文は作り直されるため、
 *       コンテナ参照だけでは検知できない。登録は Range を数本作るだけで軽く、スワイプ中は
 *       epoch が変わらない（コミット時のみ変化する）。
 *
 *       **Range は multicol フロー単位で張る**。見開きは同じチャンクを2枚のフローに描くため
 *       data-doc-offset が重複し、resolveDomPoint（内部の resolveDomAnchor がコンテナ全体を
 *       offset 昇順前提で二分探索する）をコンテナに掛けると片方のフローしか当たらず、
 *       左右どちらかのページでハイライトが消える。連続スクロールはフロー要素を持たない
 *       （DocumentScrollFlow）のでコンテナ自身を唯一のスコープとして扱う。
 *
 *       チャンク外のオフセットを渡しても弾く必要はない: resolveDomAnchor が端へクランプするため、
 *       範囲外のしおりは start/end が同じ点に潰れて collapsed Range = 不可視になり、
 *       チャンク境界をまたぐしおりは「そのフローで見えている部分」だけの Range になる。
 */
import { useEffect } from 'react';
import { resolveDomPoint } from '../../../utils/document/domOffsets';
import type { DocumentSelectionRange } from './useDocumentSelection';

interface HighlightCapableCSS {
  highlights: {
    set: (name: string, highlight: unknown) => void;
    delete: (name: string) => void;
  };
}

function highlightSupported(): boolean {
  return typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';
}

/** Range を張るスコープ（＝オフセット空間が一意な要素）。ページ送り=各フロー / 連続スクロール=コンテナ */
function offsetScopes(container: HTMLElement): HTMLElement[] {
  const flows = Array.from(container.querySelectorAll<HTMLElement>('[data-document-flow]'));
  return flows.length > 0 ? flows : [container];
}

function buildRange(scope: HTMLElement, r: DocumentSelectionRange): Range | null {
  const startPoint = resolveDomPoint(scope, r.start);
  const endPoint = resolveDomPoint(scope, r.end);
  if (!startPoint || !endPoint) return null;
  const range = scope.ownerDocument.createRange();
  range.setStart(startPoint.node, startPoint.offset);
  range.setEnd(endPoint.node, endPoint.offset);
  return range;
}

function register(container: HTMLElement, name: string, ranges: DocumentSelectionRange[]) {
  const css = CSS as unknown as HighlightCapableCSS;
  const scopes = offsetScopes(container);
  const built = ranges
    .flatMap((r) => scopes.map((scope) => buildRange(scope, r)))
    .filter((r): r is Range => r !== null);
  if (built.length === 0) {
    css.highlights.delete(name);
    return;
  }
  css.highlights.set(name, new Highlight(...built));
}

export function useDocumentHighlights(
  container: HTMLElement | null,
  bookmarkRanges: DocumentSelectionRange[],
  activeHit: DocumentSelectionRange | null,
  /** 描画中の本文が変わるたびに変化する値。変わったら Range を作り直す（冒頭 JSDoc 参照） */
  epoch: string
): void {
  useEffect(() => {
    if (!container || !highlightSupported()) return;
    register(container, 'doc-bookmark', bookmarkRanges);
    register(container, 'doc-search-active', activeHit ? [activeHit] : []);
    // epoch は再登録トリガー（本文の DOM が作り直された合図）。本体では読まないが依存には含める
  }, [container, bookmarkRanges, activeHit, epoch]);
}

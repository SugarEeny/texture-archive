/**
 * 責務: タブの横スワイプ切り替えの純粋判定（移るかどうか・ラバーバンド・スワイプとして扱わない始まり方）。
 * 利用元: useSwipeTabs（SwipeTabPanels 経由で ViewerListModal のタブ切り替え）/ useHeaderViewGesture（ヘッダー中央の表示切り替え。入力欄はフォーカス中だけ除外）
 * 依存: なし（横スクロール判定のみ getComputedStyle を使う）
 * 注意: 定数は作品一覧カードのバリアント切替（useCardVariantCarousel）と同値。
 *       片方だけ変えると指の感触がズレる。除外判定は pointerdown の時点で 1 回だけ行う。
 *       ボタンの上は除外しない（設定画面はスイッチだらけ）。誤操作は click の抑止で防ぐ。
 */

export const TAB_SWIPE_COMMIT_MIN_PX = 40;
export const TAB_SWIPE_COMMIT_RATIO = 0.25;
/** 高速フリックでコミットする速度（px/ms） */
export const TAB_SWIPE_VELOCITY = 0.5;
/** 端で戻り / 進み方向へドラッグした時の圧縮率 */
export const TAB_SWIPE_RUBBER_BAND = 0.3;
/** 画面の左右端のこの幅以内から始めたスワイプは扱わない（iOS の戻るジェスチャ対策） */
export const TAB_SWIPE_EDGE_GUARD_PX = 16;

export type TabSwipeDirection = 'next' | 'prev';

/** 離した時に隣のタブへ移るか。左スワイプ（dx < 0）= next / 右スワイプ = prev。移らないなら null */
export function resolveTabSwipe(
  dx: number,
  elapsedMs: number,
  width: number
): TabSwipeDirection | null {
  const threshold = Math.max(TAB_SWIPE_COMMIT_MIN_PX, width * TAB_SWIPE_COMMIT_RATIO);
  const velocity = elapsedMs > 0 ? Math.abs(dx) / elapsedMs : Infinity;
  if (dx === 0) return null;
  if (Math.abs(dx) < threshold && velocity < TAB_SWIPE_VELOCITY) return null;
  return dx < 0 ? 'next' : 'prev';
}

/** 先頭で戻る方向 / 末尾で進む方向のドラッグだけ圧縮した追従量 */
export function followTabDrag(dx: number, index: number, count: number): number {
  const atEdge = (dx > 0 && index <= 0) || (dx < 0 && index >= count - 1);
  return atEdge ? dx * TAB_SWIPE_RUBBER_BAND : dx;
}

const TEXT_INPUT_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
const ALWAYS_EXCLUDED_SELECTOR = '[role="slider"], [data-no-tab-swipe]';
const INPUT_SELECTOR = `${TEXT_INPUT_SELECTOR}, ${ALWAYS_EXCLUDED_SELECTOR}`;

export interface TabSwipeExclusionOptions {
  /** true なら入力欄はフォーカス中（document.activeElement がその要素）の時だけ除外する。スライダー / data-no-tab-swipe は常に除外 */
  inputOnlyWhenFocused?: boolean;
}

function isExcludedByTarget(target: Element, inputOnlyWhenFocused: boolean): boolean {
  if (!inputOnlyWhenFocused) return target.closest(INPUT_SELECTOR) !== null;
  if (target.closest(ALWAYS_EXCLUDED_SELECTOR)) return true;
  const input = target.closest(TEXT_INPUT_SELECTOR);
  return input !== null && input === document.activeElement;
}

function isHorizontallyScrollable(el: Element): boolean {
  const { overflowX } = getComputedStyle(el);
  return (overflowX === 'auto' || overflowX === 'scroll') && el.scrollWidth > el.clientWidth;
}

/** pointerdown の始まり方がスワイプ対象外か（入力部品 / 横スクロール祖先 / data-no-tab-swipe / 画面端） */
export function isTabSwipeExcludedTarget(
  target: EventTarget | null,
  root: Element,
  clientX: number,
  viewportWidth: number,
  options: TabSwipeExclusionOptions = {}
): boolean {
  if (clientX < TAB_SWIPE_EDGE_GUARD_PX || clientX > viewportWidth - TAB_SWIPE_EDGE_GUARD_PX) {
    return true;
  }
  if (!(target instanceof Element)) return false;
  if (isExcludedByTarget(target, options.inputOnlyWhenFocused === true)) return true;
  for (let node: Element | null = target; node; node = node.parentElement) {
    if (isHorizontallyScrollable(node)) return true;
    if (node === root) break;
  }
  return false;
}

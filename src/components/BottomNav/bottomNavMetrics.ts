/**
 * 責務: ボトムタブバーの高さを、バー本体と本文の余白計算とで共有する
 * 利用元: BottomNav（自身の高さ）/ AppLayout（CSS 変数の値・本文の下余白）
 * 依存: なし
 * 注意: バーは fixed で浮くため、本文（#main-scroll-container）側で同じ高さを空ける必要がある。
 *       ただし padding-bottom では駄目で margin-bottom を使う。スクロール可能領域は
 *       「自分の padding box + 子孫の margin box」の和集合と定義されているので、padding の帯は
 *       最初からスクロール可能領域に含まれており、そこへはみ出した中身はスクロール余地を
 *       一切生まない（＝バーの裏に潜ったまま指で出せない死角になる）。margin ならスクロール
 *       ポート自体がバーの上端で終わるため死角ができない。
 *       数値が 2 箇所に散ると片方だけずれて最終行が隠れる。
 */

/** バー本体の高さ（safe-area は別途 padding で足す） */
export const BOTTOM_NAV_HEIGHT_CLASS = 'h-14';

/**
 * 本文の下余白に使う CSS 変数。非表示時は 0px が入る（既定値は index.css の `:root`）。
 * Tailwind の arbitrary value は文字列を補間できないため、クラス側
 * （BOTTOM_NAV_GAP_CLASS / ScrollTopButton）は変数名を直書きしている。
 */
export const BOTTOM_NAV_HEIGHT_VAR = '--ta-bottom-nav-h';

/** バーが出ているときの変数値。h-14 = 3.5rem + ホームインジケータ分 */
export const BOTTOM_NAV_HEIGHT_VALUE = 'calc(3.5rem + env(safe-area-inset-bottom))';

/**
 * 本文（#main-scroll-container）側でバーのぶんを空けるクラス。
 * padding ではなく margin であることが要（冒頭の「注意」参照）。バーが無い環境では変数が 0px。
 */
export const BOTTOM_NAV_GAP_CLASS = 'mb-[var(--ta-bottom-nav-h)]';

/**
 * 画像/動画ビューアー フローティングメニュー共通スタイル（ライト/ダーク両対応）。
 * ライト = 明るい面 + 黒系の文字/アイコン / ダーク = 従来の neutral-800 + 白系。
 * 中央オーバーレイ（再生ボタン・ローディング/エラー・ズーム/方向インジケータ）と
 * 全画面背景は対象外（常にダークのまま）。
 */

/**
 * compact 横画面時の上部バー・下部パネル共通幅式。
 * 左右 safe-area のうち大きい方（ノッチ側）に両側を合わせ対称インセットにする。
 * CSS 回転時は --viewer-safe-{left,right} が物理向きに合わせてリマップされる。
 */
export const FLOATING_COMPACT_WIDTH =
  'calc(100% - 2 * max(0.75rem, var(--viewer-safe-left), var(--viewer-safe-right)))';

/**
 * compact 横画面時の上部バー・下部パネル共通の画面端からの距離（inline style 用）。
 * 上下とも同式 = max(top, bottom) で各 safe-area をクリアしつつ端余白を対称化。
 * CSS 回転時は --viewer-safe-{top,bottom} がリマップされ物理ノッチを回避する。
 */
export const FLOATING_COMPACT_EDGE_GAP =
  'calc(0.25rem + max(var(--viewer-safe-top), var(--viewer-safe-bottom)))';

/** 半透明グラスのパネル外枠（上部バー / 下部パネル）。 */
export const FLOATING_SURFACE =
  'bg-neutral-100/85 border border-black/10 dark:bg-neutral-800/75 dark:border-white/[0.08]';

/** ドロップダウン面（速度 / 画質 / ズームモード）。 */
export const FLOATING_MENU_SURFACE =
  'bg-neutral-100 border border-black/10 text-neutral-900 dark:bg-neutral-800 dark:border-white/[0.08] dark:text-white';

/** アイコン / 主要ボタン文字（黒系 ↔ 白）。 */
export const FLOATING_ICON =
  'text-neutral-900 hover:text-neutral-900 dark:text-white dark:hover:text-white';

/** タイトル・ページ番号など強調テキスト。 */
export const FLOATING_TEXT_STRONG = 'text-neutral-900 dark:text-white';

/** 副次テキスト（時間の分母・サブタイトル・フレーム数など）。 */
export const FLOATING_TEXT_MUTED = 'text-neutral-500 dark:text-white/50';

/** ホバー背景。 */
export const FLOATING_HOVER = 'hover:bg-black/[0.06] dark:hover:bg-white/10';

/** 区切り線。 */
export const FLOATING_DIVIDER = 'border-black/10 dark:border-white/5';

/** 内側グループ面（ズーム操作群の枠など）。 */
export const FLOATING_INSET = 'bg-black/[0.04] dark:bg-white/5';

/**
 * ページ番号の隣に並ぶチップ（差分 / ギャラリー）。右隣の `FloatingMenuButton` と同じ
 * ghost Button（`size='icon'` = 36px 角・アイコン 20px・text-sm）に、文字ぶんの幅と左右余白を足す。
 * 狭いパネル（コンテナ幅 28rem 未満）では各チップが文字を畳むので、余白も戻して右と同じ正方形にする。
 * `h-9` は `size-9` と `w-auto` の衝突で高さが落ちないための保険
 */
export const FLOATING_CHIP = 'h-9 w-auto px-3 @max-md:px-2';

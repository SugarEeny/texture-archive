// 横方向 safe-area フラッシュクラス。
// スクロール親が env(safe-area-inset-*) を付与するため、各ページ自身のガターを
// max(0, gutter - env) に変換し、合計 = max(gutter, env) にする。
// 縦画面(env≈0): 従来ガター維持。横画面ノッチ側(env>gutter): safe-area 境界へフラッシュ。

/** px-5 / p-5 (1.25rem) ガター用。追加・編集シェル・ゴミ箱ページなど。 */
export const FLUSH_PX_5 =
  'pl-[max(0px,1.25rem_-_env(safe-area-inset-left))] pr-[max(0px,1.25rem_-_env(safe-area-inset-right))]';

/** px-4 sm:px-8 (1rem / 2rem) ガター用。マスター・メタデータ系ページ用。 */
export const FLUSH_PX_MASTER =
  'pl-[max(0px,1rem_-_env(safe-area-inset-left))] pr-[max(0px,1rem_-_env(safe-area-inset-right))] sm:pl-[max(0px,2rem_-_env(safe-area-inset-left))] sm:pr-[max(0px,2rem_-_env(safe-area-inset-right))]';

/**
 * 追加 / 編集シェルの外側。FLUSH_PX_5 に加えて、**画面幅 700px 未満（スマホ）では外の余白を外す**
 * （フォームを全幅にする。承認済み案 B）。
 *
 * - 中のパネルを負の margin で外へ出す形は採らない。シェルの form / @container が overflow-hidden で、
 *   外へ出た分が切り取られる（iOS で文字の頭と入力欄の左の枠が欠けた）
 * - 余白をコンテナの幅で決めると、余白を外すとコンテナが広がって判定が往復する。画面幅で決めるので往復しない
 * - 0 にしてよいのは、safe-area の分はスクロール親が別に付けているため（上の FLUSH_PX_5 の説明）
 */
export const FLUSH_PX_5_FORM_SHELL = `${FLUSH_PX_5} max-[700px]:pl-0 max-[700px]:pr-0`;

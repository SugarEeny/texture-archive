/**
 * 破壊的操作の outline ボタンの見た目。
 *
 * design_system §6.1 の例外「押すと消える / 外れるものは destructive の淡い面」を
 * outline ボタンに当てたもの。意味色には `-soft` の面トークンを持たせていないため、
 * 現状は濃度指定（`/30` `/10`）で書く（§6.1 の注記どおり。将来 `-soft` を足すならここも揃える）。
 *
 * **作品一覧の一括操作（`contents/SelectionModeBar`）と採録の削除で共有する。**
 * 文字列を各所に複製すると、片方だけ色や境界の濃度を直したときに
 * 「同じ削除ボタンなのに画面によって色が違う」が静かに起きる。
 */
export const DESTRUCTIVE_OUTLINE_CLASS =
  'gap-1.5 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10';

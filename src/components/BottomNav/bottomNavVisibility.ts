/**
 * 責務: ボトムタブバーを出すかどうかの判定
 * 利用元: AppLayout
 * 依存: なし（純粋関数）
 * 注意: AppLayout に条件式を直接書かず切り出しているのは、画面種別ごとの分岐が
 *       ヘッダー / サイドバーの表示条件と絡んで読みにくくなるため（AppLayout は
 *       行数の目安 200 行を既に超えている）。
 */

export interface BottomNavVisibilityInput {
  /** pointer: coarse かつ幅 < 1024px（useTouchSurface） */
  isTouchSurface: boolean;
  isViewerView: boolean;
}

export function shouldShowBottomNav({
  isTouchSurface,
  isViewerView
}: BottomNavVisibilityInput): boolean {
  if (!isTouchSurface) return false;
  // ビューアーは全画面。下部にはフロートパネルとミニプレイヤーが出るので共存できない
  if (isViewerView) return false;
  return true;
}

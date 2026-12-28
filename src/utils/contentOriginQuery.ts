/**
 * 責務: 一覧 → 作品詳細の遷移に「どの入口から開いたか」を URL クエリで引き継ぐ
 * 利用元: contents/useContentCardActions
 * 依存: contentListQuery（マイリストの入口）
 * 注意: 入口は複数（カスタムビュー / マイリスト）あるが、引き継ぎは**必ずこの1関数**を通す。
 *       入口ごとに関数を分けると呼び出し側でチェーンすることになり、1段目が付けたクエリで
 *       2段目のパス判定（CONTENT_PATH_PATTERN）が外れて黙って no-op になる。
 */

import { activeListId, buildListSearch } from './contentListQuery';

/** 作品ページのパス（`/contents/:id`）。ビューアー URL やクエリ付きは対象外 */
const CONTENT_PATH_PATTERN = /^\/contents\/[^/?]+$/;

/**
 * 一覧からの遷移先に、いま開いている入口の文脈を足す。
 *
 * サイドバーはこのクエリを見て、作品詳細の項目を「すべての作品」ではなく
 * 該当する入口（ビュー行 / マイリスト行）の直下にぶら下げる。文脈を作るのは一覧を見て
 * いるときだけで、詳細ページの関連作品などから辿った先は引き継がない
 * （その入口で見ていた作品ではないため）。
 */
export function withOriginContext(
  path: string,
  location: { pathname: string; search: string }
): string {
  if (location.pathname !== '/contents') return path;
  if (!CONTENT_PATH_PATTERN.test(path)) return path;
  const params = new URLSearchParams(location.search);
  const viewId = params.get('view');
  if (viewId) return `${path}?view=${encodeURIComponent(viewId)}`;
  // マーカー無しの `list=`（絞り込みドロワー経由）は入口ではないので activeListId が null を返す
  const listId = activeListId(params);
  return listId === null ? path : `${path}?${buildListSearch(listId)}`;
}

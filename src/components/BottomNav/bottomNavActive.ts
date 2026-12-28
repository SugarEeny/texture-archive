/**
 * 責務: ボトムタブバーの各タブが現在地かどうかの判定
 * 利用元: BottomNav
 * 依存: Sidebar/sidebarSections（判定の本体）/ utils/contentListQuery
 * 注意: 判定ロジックはサイドバーのセクション定義を**再利用する**。同じ URL 体系に対して
 *       2 つの現在地判定を持つと、片方だけ直したときに下タブとサイドバーで現在地が
 *       食い違う（`/contents` はコンテンツとマイリストの両方が使う URL で、
 *       どちらが現在地かはクエリのマーカーで決まる → contentListQuery の JSDoc）。
 */
import { SIDEBAR_SECTIONS } from '../Sidebar/sidebarSections';
import { activeListId } from '../../utils/contentListQuery';

/** 「作品」タブ。作品詳細・ゴミ箱・カスタムビューも配下として点灯する */
export function isContentsTabActive(pathname: string, search: string): boolean {
  return SIDEBAR_SECTIONS.contents.matches(pathname, search);
}

/**
 * 「お気に入り」タブ。マイリストが現在地で、かつそれがお気に入りリストのときだけ点灯する
 * （他のマイリストはサイドバー側の導線なのでタブは消灯のまま）。
 */
export function isFavoritesTabActive(
  pathname: string,
  search: string,
  favoritesListId: number | null
): boolean {
  if (favoritesListId === null) return false;
  if (!SIDEBAR_SECTIONS.lists.matches(pathname, search)) return false;
  return activeListId(new URLSearchParams(search)) === favoritesListId;
}

/**
 * 「設定」タブ。サイドバーの `admin` セクションはユーザー管理も含むためここでは使わない
 * （タブが開くのは /settings だけで、/admin/users はサイドバー専用の導線）。
 */
export function isSettingsTabActive(pathname: string): boolean {
  return pathname === '/settings';
}

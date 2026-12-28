/**
 * 責務: 「サイドバーのマイリスト行から開いた」ことを表す URL マーカーの組み立て・判定
 * 利用元: Sidebar/ContentListsSection（遷移先とアクティブ判定）/ Sidebar/sidebarSections（ルートのハイライト）
 * 依存: なし
 * 注意: `list` は絞り込みドロワー（useFilterState の FILTER_PARAM_KEYS）も書くパラメータで、
 *       「リスト行から開いた」と「一覧でリスト絞り込みをかけた」は URL 上で同じ形になる。
 *       前者だけに付くマーカーを別キーで持ち、どちらの現在地なのかを区別する。
 *       マーカーは FILTER_PARAM_KEYS の外なので、カスタムビューの保存値には入らない
 *       （customViewQuery の VIEW_QUERY_KEYS ホワイトリストで落ちる）。
 */

const ORIGIN_KEY = 'from';
const ORIGIN_VALUE = 'list';

/** サイドバーのマイリスト行から開くときの URL クエリ */
export function buildListSearch(listId: number): string {
  return `list=${listId}&${ORIGIN_KEY}=${ORIGIN_VALUE}`;
}

/** いま見ているのがマイリストの行そのものか（一覧でのリスト絞り込みと区別する） */
export function isListOrigin(params: URLSearchParams): boolean {
  if (params.get(ORIGIN_KEY) !== ORIGIN_VALUE) return false;
  // マーカーだけ残ってリストが外れた状態（ドロワーで絞り込みを消した後）は現在地ではない
  return activeListIdOf(params) !== null;
}

/** マイリスト行から開いているリストの id。絞り込み経由やリスト無しなら null */
export function activeListId(params: URLSearchParams): number | null {
  return isListOrigin(params) ? activeListIdOf(params) : null;
}

/** 0・NaN は「絞り込みなし」に倒す（リスト id は 1 始まり。useFilterState と同じ扱い） */
function activeListIdOf(params: URLSearchParams): number | null {
  return Number(params.get('list')) || null;
}

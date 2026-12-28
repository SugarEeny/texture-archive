/**
 * 責務: カスタムビューが保存する URL クエリ（絞り込み + 並び替え）の抽出・組み立て・差分判定
 * 利用元: useActiveCustomView / useCustomViews / ControlFooter / CustomViewsSection
 *         （一覧→詳細への `view` の引き継ぎは contentOriginQuery が担う）
 * 依存: useFilterState（FILTER_PARAM_KEYS）/ contentsView（isSameView）
 * 注意: ビューは filter/sort を構造化せず URL クエリ文字列のまま保存する。書き込み側・読み出し側の
 *       両方でここを通し、ホワイトリスト（VIEW_QUERY_KEYS）の外のキーが保存値に混ざらないようにする。
 *       検索語 q と出版社/著者バナー（publisher/creator）は「その場の探し物」でありビューの一部では
 *       ないため意図的に除外する（ビューを開くと消える）。
 */
import { FILTER_PARAM_KEYS } from '../hooks/useFilterState';
import { isSameView } from './contentsView';
import type { ContentsViewSettings } from '../types/contentsView';
import type { CustomView } from '../types/customView';

/** ビューが保存するクエリキー。この配列の順序が正規化後の並び順になる */
const VIEW_QUERY_KEYS: readonly string[] = [...FILTER_PARAM_KEYS, 'sort'];

/**
 * 絞り込みと並び替えだけを、キー順を固定して取り出す。
 * 差分判定（isViewDirty）を単なる文字列比較にするための正規化を兼ねる。
 */
export function pickViewQuery(params: URLSearchParams): string {
  const next = new URLSearchParams();
  for (const key of VIEW_QUERY_KEYS) {
    const value = params.get(key);
    if (value) next.set(key, value);
  }
  return next.toString();
}

/** ビューを開くときの URL クエリ。`view=<id>` を先頭に置き、保存済みの条件を続ける */
export function buildViewSearch(view: CustomView): string {
  const query = pickViewQuery(new URLSearchParams(view.query));
  return query
    ? `view=${encodeURIComponent(view.id)}&${query}`
    : `view=${encodeURIComponent(view.id)}`;
}

/** 保存値からずれているか。絞り込み・並び替え・表示設定のどれか1つでも違えば未保存 */
export function isViewDirty(
  view: CustomView,
  params: URLSearchParams,
  currentView: ContentsViewSettings
): boolean {
  if (pickViewQuery(params) !== pickViewQuery(new URLSearchParams(view.query))) return true;
  return !isSameView(currentView, view.view);
}

import { useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCustomViews } from './useCustomViews';
import { subscribeContentsView, getContentsView } from '../utils/contentsViewStore';
import { isViewDirty } from '../utils/customViewQuery';
import type { CustomView } from '../types/customView';

/**
 * URL の `view` パラメータから、いま開いているカスタムビューと未保存差分の有無を読む（読み取り専用）。
 *
 * 実際に表示設定を切り替えるのは useCustomViewSession の役目で、こちらは何の副作用も持たない。
 * ヘッダーのボタン（ドットの意味）とドロワーのフッターという離れた 2 か所が同じ判定を要るため
 * 切り出している。
 *
 * ビューが未取得の間は activeView が null になる（＝素の一覧として振る舞う）。取得が済めば
 * 購読経由で再レンダーされ、そこで初めてビューとして扱われる。
 */
export function useActiveCustomView(): { activeView: CustomView | null; isDirty: boolean } {
  const [searchParams] = useSearchParams();
  const { views } = useCustomViews();
  const contentsView = useSyncExternalStore(subscribeContentsView, getContentsView);

  const viewId = searchParams.get('view');
  const activeView = viewId ? (views.find((v) => v.id === viewId) ?? null) : null;

  return {
    activeView,
    isDirty: activeView ? isViewDirty(activeView, searchParams, contentsView) : false
  };
}

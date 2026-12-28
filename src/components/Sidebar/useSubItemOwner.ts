import { useCustomViews } from '../../hooks/useCustomViews';
import { useContentLists } from '../../hooks/useContentLists';
import { activeListId } from '../../utils/contentListQuery';

interface SubItemOwner {
  /** 子アイテムを預けるカスタムビューの id。持ち主がビューでなければ null */
  ownerViewId: string | null;
  /** 子アイテムを預けるマイリストの id。持ち主がリストでなければ null */
  ownerListId: number | null;
}

/**
 * いま見ている作品（サイドバーの子アイテム）を、どの入口の下にぶら下げるかを URL から決める。
 *
 * URL のマーカーを持ち主とみなす。一覧を開いた瞬間にハイライトが飛ばないよう、
 * 一覧の取得前は実在するものとして扱い、取得後にだけ実在しない ID を捨てる
 * （消した入口の詳細ページを開いたまま、が唯一のケース。行が無いと子アイテムを
 * 見失うので「すべての作品」の下へ落とす）。
 *
 * ビューとリストのマーカーが同時に立つことは操作上ないが、判定は**ビュー優先**で固定する。
 */
export function useSubItemOwner(search: string): SubItemOwner {
  const params = new URLSearchParams(search);
  const { views, isLoaded: viewsLoaded } = useCustomViews();
  const { lists, isLoaded: listsLoaded } = useContentLists();

  const viewIdInUrl = params.get('view');
  const ownerViewId =
    viewIdInUrl && (!viewsLoaded || views.some((v) => v.id === viewIdInUrl)) ? viewIdInUrl : null;

  // マーカー無しの `list=`（絞り込みドロワー経由）は入口ではないので activeListId が null を返す
  const listIdInUrl = activeListId(params);
  const ownerListId =
    !ownerViewId &&
    listIdInUrl !== null &&
    (!listsLoaded || lists.some((l) => l.id === listIdInUrl))
      ? listIdInUrl
      : null;

  return { ownerViewId, ownerListId };
}

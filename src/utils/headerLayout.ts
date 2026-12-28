import { cn } from '@/lib/utils';

/**
 * ヘッダーラッパーのレイアウトクラスを組み立てる。
 * - 通常ページ: `relative` でフローに含める。高さは残したまま opacity だけ落とす
 *   （表示/非表示でコンテンツが上下に跳ねるのを防ぐ）。
 * - ビューアー: `absolute` でフローから外す。`opacity-0` だけだと高さが残り、
 *   透明な帯越しにルートの `bg-background`（ライトテーマではほぼ白）が
 *   「白いヘッダー」として読み込み中／エラー画面の上部に見えてしまう。
 */
export function getHeaderLayoutClass(params: {
  isViewerView: boolean;
  showHeader: boolean;
}): string {
  return cn(
    'relative z-20 transition-opacity duration-300 w-full',
    params.isViewerView && 'absolute top-0 left-0 right-0',
    params.showHeader ? 'opacity-100' : 'opacity-0 pointer-events-none'
  );
}

/** SP ヘッダー左のパンくず枠を出すか。/contents の一覧は中央に検索欄があるので出さない */
export function shouldShowHeaderLocation(params: {
  isNarrowMode: boolean;
  isContentsListView: boolean;
}): boolean {
  return params.isNarrowMode && !params.isContentsListView;
}

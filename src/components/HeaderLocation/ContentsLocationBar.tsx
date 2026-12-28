import { useLocation } from 'react-router-dom';
import { ContentsControlButton } from '../contents/ContentsControlButton';
import { useCustomViews } from '../../hooks/useCustomViews';
import { resolveContentsNavLocation } from '../Sidebar/contentsSectionPages';
import { HeaderBreadcrumb } from './HeaderBreadcrumb';

/**
 * SP の作品一覧ヘッダーに出すパンくず行。検索欄の代わりに「作品 › ページ ⌄」を出し、
 * 右に「表示・絞り込み」を残す（検索欄のときと同じ位置）。
 * カスタムビューはサイドバーと同じストアから読む（未取得の間は現在地のページ名を決めない）。
 */
export function ContentsLocationBar() {
  const { pathname, search } = useLocation();
  const { views, isLoaded } = useCustomViews();
  const location = resolveContentsNavLocation(pathname, search, isLoaded ? views : null);
  if (!location) return null;

  return (
    <div className='flex min-w-0 items-center gap-2'>
      <HeaderBreadcrumb location={location} />
      <div className='shrink-0'>
        <ContentsControlButton />
      </div>
    </div>
  );
}

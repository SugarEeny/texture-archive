import { Home, Star, Settings, Menu } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BottomNavItem } from './BottomNavItem';
import { BOTTOM_NAV_HEIGHT_CLASS } from './bottomNavMetrics';
import { isContentsTabActive, isFavoritesTabActive, isSettingsTabActive } from './bottomNavActive';
import { useContentLists } from '../../hooks/useContentLists';
import { buildListSearch } from '../../utils/contentListQuery';
import { cn } from '@/lib/utils';

interface Props {
  /** 表示するか。false でも DOM には残し、画面外へスライドさせる */
  open: boolean;
  onMenuClick: () => void;
}

/**
 * スマホ（タッチ端末かつ narrow）で画面下端に出す主要ページのタブバー。
 *
 * 主要 3 ページ + サイドバーを開く「メニュー」の 4 タブ。それ以外のページは
 * 従来どおりサイドバー経由で開く。
 *
 * z-30 は既存の下部固定 UI（表示・絞り込みドロワー z-40 / BottomSheet z-50 /
 * サイドバーのバックドロップ z-40 / ビューアー z-60）**より下**。それらが開いている間は
 * 自動的に覆われるので、こちら側で開閉状態を知る必要がない。
 *
 * 「お気に入り」に専用ルートは無く、実体はシステムマイリストの
 * `/contents?list=<id>&from=list`（サイドバーの行と同じ URL）。id はマイリストの取得後に
 * 決まるため、それまでは無効化して位置だけ確保する。
 */
export function BottomNav({ open, onMenuClick }: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const { favoritesListId } = useContentLists();

  const { pathname, search } = location;
  const favoritesHref =
    favoritesListId === null ? null : `/contents?${buildListSearch(favoritesListId)}`;

  const go = (to: string) => {
    // 「タブのルートに戻る」挙動。同じ URL へ戻ったときは React Router が何もしないので、
    // スクロール位置は自分で先頭へ戻す（一覧の Virtuoso もこの要素をスクロール親にしている）
    document.getElementById('main-scroll-container')?.scrollTo({ top: 0 });
    navigate(to);
  };

  return (
    <nav
      aria-label='主要ページ'
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card',
        'pb-[env(safe-area-inset-bottom)] transition-transform duration-300',
        open ? 'translate-y-0' : 'pointer-events-none translate-y-full'
      )}
    >
      <div className={cn('grid grid-cols-4', BOTTOM_NAV_HEIGHT_CLASS)}>
        <BottomNavItem
          icon={Home}
          label='作品'
          active={isContentsTabActive(pathname, search)}
          onClick={() => go('/contents')}
        />
        <BottomNavItem
          icon={Star}
          label='お気に入り'
          active={isFavoritesTabActive(pathname, search, favoritesListId)}
          disabled={favoritesHref === null}
          onClick={() => favoritesHref && go(favoritesHref)}
        />
        <BottomNavItem
          icon={Settings}
          label='設定'
          active={isSettingsTabActive(pathname)}
          onClick={() => go('/settings')}
        />
        <BottomNavItem icon={Menu} label='メニュー' onClick={onMenuClick} />
      </div>
    </nav>
  );
}

import React from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { useCurrentContent } from '../contexts/CurrentContentContext';
import { useAuth } from '../contexts/AuthContext';
import { Trash2, Home } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NavItem } from './Sidebar/NavItem';
import { SidebarSection } from './Sidebar/SidebarSection';
import { useSidebarSections } from './Sidebar/useSidebarSections';
import type { SidebarSectionId } from './Sidebar/sidebarSections';
import { SectionPageList } from './Sidebar/SectionPageList';
import { SECTION_PAGES } from './Sidebar/sidebarPages';
import { InboxSection } from './Sidebar/InboxSection';
import { LogoutNavItem } from './Sidebar/LogoutNavItem';
import { CustomViewsSection } from './Sidebar/CustomViewsSection';
import { ContentListsSection } from './Sidebar/ContentListsSection';
import { PlaylistsSection } from './Sidebar/PlaylistsSection';
import { BookmarkListsSection } from './Sidebar/BookmarkListsSection';
import { ContentSubNavItem } from './Sidebar/ContentSubNavItem';
import { DashboardsSection } from './Sidebar/DashboardsSection';
import { useSubItemAnimation } from './Sidebar/useSubItemAnimation';
import { useSubItemOwner } from './Sidebar/useSubItemOwner';
import { isListOrigin } from '../utils/contentListQuery';

const Sidebar: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { dashboardId } = useParams<{ dashboardId: string }>();
  const { currentContent } = useCurrentContent();
  const { isAdmin } = useAuth();

  const { isOpen, toggle, containsActive } = useSidebarSections(location.pathname, location.search);

  const handleNavigateDashboard = React.useCallback(
    (id: string) => navigate(`/dashboard/${id}`),
    [navigate]
  );

  const isDashboardView = location.pathname.startsWith('/dashboard');
  const isContentsView = location.pathname === '/contents';
  const isContentSubView =
    location.pathname.startsWith('/contents/') && !location.pathname.startsWith('/contents/add');

  const shouldShowSubItem = isContentSubView && !!currentContent;
  const { rendered: subItemRendered, visible: subItemVisible } =
    useSubItemAnimation(shouldShowSubItem);

  // 子アイテムをどの入口（カスタムビュー / マイリスト）の下にぶら下げるか
  const { ownerViewId, ownerListId } = useSubItemOwner(location.search);
  const hasOwner = !!ownerViewId || ownerListId !== null;

  // currentContent は先に消えることがある（一覧へ戻った直後）。フェードアウト中も
  // 要素は残す必要があるので、描画可否は subItemRendered だけで決める。
  // 入口を持つときはクリック先にマーカーを残す（落とすと項目が「すべての作品」へ飛ぶ）
  const subItem = subItemRendered ? (
    <ContentSubNavItem
      visible={subItemVisible}
      title={currentContent?.title ?? ''}
      onClick={() =>
        currentContent &&
        navigate(`/contents/${currentContent.id}${hasOwner ? location.search : ''}`)
      }
    />
  ) : null;

  // カスタムビュー / マイリストの行から開いている間は、現在地の表示を その行が
  // 引き受けるので「すべての作品」は消灯する。
  // 一覧でリスト絞り込みをかけただけなら現在地はここなので消灯しない
  const listOwnsLocation = isListOrigin(new URLSearchParams(location.search));
  const isContentsGroupActive =
    !ownerViewId && !listOwnsLocation && (isContentsView || isContentSubView || subItemRendered);

  const sectionProps = (id: SidebarSectionId) => ({
    id,
    open: isOpen(id),
    activeInside: containsActive(id),
    onToggle: () => toggle(id)
  });

  return (
    <div className='h-full flex flex-col bg-card text-card-foreground w-62.5 border-r border-border pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)]'>
      {/* ロゴ */}
      <div className='h-16 flex items-center gap-2 px-5 shrink-0'>
        <img src='/icons/icon-small.svg' alt='' className='size-6 shrink-0' />
        <span className='font-bold text-lg tracking-tight'>TextureArchive</span>
      </div>

      <nav className='flex-1 overflow-y-auto pb-4'>
        {/* 0件でもセクションごと隠さない。隠すと最初の1枚を作る導線が無くなるため
            （未取得の間は DashboardsSection 側が null を返すのでちらつかない） */}
        <SidebarSection {...sectionProps('dashboard')}>
          <DashboardsSection
            activeId={isDashboardView ? dashboardId : undefined}
            onNavigate={handleNavigateDashboard}
          />
        </SidebarSection>

        <SidebarSection {...sectionProps('contents')}>
          {/* すべての作品 + 詳細ページ子アイテムをまとめてグループ化 */}
          <div
            data-testid='contents-nav-group'
            className={cn(
              'mx-2 my-0.5 rounded-xl overflow-hidden transition-colors duration-200',
              isContentsGroupActive && 'bg-primary-soft'
            )}
          >
            {/* すべての作品 */}
            <div
              className={cn(
                'flex items-center gap-3 px-3 py-2 cursor-pointer text-sm transition-colors',
                isContentsGroupActive
                  ? 'text-primary font-medium'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              )}
              onClick={() => navigate('/contents')}
            >
              <span className='shrink-0 flex items-center justify-center'>
                <Home size={16} />
              </span>
              <span className='truncate'>すべての作品</span>
            </div>

            {/* 子アイテム: 入口経由で開いた作品はその行の下へ移すのでここには出さない */}
            {!hasOwner && subItem}
          </div>

          <CustomViewsSection
            pathname={location.pathname}
            navigate={navigate}
            subItem={ownerViewId ? subItem : null}
          />

          {/* 論理削除された作品の置き場なので「コンテンツ」の一員。
              操作（復元・完全削除）は admin 限定なので導線ごと隠す */}
          {isAdmin && (
            <NavItem
              icon={<Trash2 size={16} />}
              label='ゴミ箱'
              active={location.pathname === '/trash'}
              onClick={() => navigate('/trash')}
            />
          )}
        </SidebarSection>

        <SidebarSection {...sectionProps('lists')}>
          <ContentListsSection
            pathname={location.pathname}
            navigate={navigate}
            subItem={ownerListId !== null ? subItem : null}
          />
        </SidebarSection>

        <SidebarSection {...sectionProps('playlists')}>
          <PlaylistsSection pathname={location.pathname} navigate={navigate} />
        </SidebarSection>

        <SidebarSection {...sectionProps('bookmarkLists')}>
          <BookmarkListsSection pathname={location.pathname} navigate={navigate} />
        </SidebarSection>

        {/* マイリスト（手で選んだ作品の集合）とは別物。
            こちらは作品を属性から辿る入口なのでセクションを分ける */}
        <SidebarSection {...sectionProps('catalog')}>
          <SectionPageList
            pages={SECTION_PAGES.catalog ?? []}
            pathname={location.pathname}
            navigate={navigate}
            isAdmin={isAdmin}
          />
        </SidebarSection>

        {/* 作品追加・マスタ編集は admin 限定（writeGuard によりサーバー側でも 403）。
            一般ユーザーには操作できない導線を出さない */}
        {isAdmin && (
          <>
            <InboxSection
              {...sectionProps('inbox')}
              pathname={location.pathname}
              navigate={navigate}
              isAdmin={isAdmin}
            />
            <SidebarSection {...sectionProps('add')}>
              <SectionPageList
                pages={SECTION_PAGES.add ?? []}
                pathname={location.pathname}
                navigate={navigate}
                isAdmin={isAdmin}
              />
            </SidebarSection>
            <SidebarSection {...sectionProps('master')}>
              <SectionPageList
                pages={SECTION_PAGES.master ?? []}
                pathname={location.pathname}
                navigate={navigate}
                isAdmin={isAdmin}
              />
            </SidebarSection>
          </>
        )}

        <SidebarSection {...sectionProps('admin')}>
          <SectionPageList
            pages={SECTION_PAGES.admin ?? []}
            pathname={location.pathname}
            navigate={navigate}
            isAdmin={isAdmin}
          />
          {/* ストレージ・統計・設定は admin セクション内だが全員に見せる（adminOnly で絞る） */}
          <LogoutNavItem />
        </SidebarSection>
      </nav>
    </div>
  );
};

export default Sidebar;

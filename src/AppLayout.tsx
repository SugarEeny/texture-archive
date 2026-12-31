import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type CSSProperties,
  type RefObject
} from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import './index.css';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import UploadQueueIcon from './components/UploadQueueIcon';
import BackgroundTaskIcon from './components/BackgroundTaskIcon';
import { useBackgroundTaskPresence } from './contexts/BackgroundTaskContext';
import { AppProviders } from './AppProviders';
import { AppHeaderCenter } from './components/AppHeaderCenter';
import { BottomNav } from './components/BottomNav/BottomNav';
import { HeaderLocationSlot } from './components/HeaderLocation/HeaderLocationSlot';
import { shouldShowBottomNav } from './components/BottomNav/bottomNavVisibility';
import {
  BOTTOM_NAV_HEIGHT_VAR,
  BOTTOM_NAV_HEIGHT_VALUE,
  BOTTOM_NAV_GAP_CLASS
} from './components/BottomNav/bottomNavMetrics';
import { MiniPlayer } from './components/MiniPlayer';
import { useMiniPlayerActive } from './hooks/useMiniPlayerState';
import { useCloseSidebarOnNavigate } from './hooks/useCloseSidebarOnNavigate';
import { useTouchSurface } from './hooks/useTouchSurface';
import { useNewBadgeSetting } from './utils/newBadgeSettingStore';
import { useTagOrderSetting } from './utils/tagOrderSettingStore';
import { isViewerPath } from './utils/routePredicates';
import { resolveContentsListScope } from './utils/contentsListScope';
import { shouldShowHeaderLocation, getHeaderLayoutClass } from './utils/headerLayout';
import { cn } from '@/lib/utils';
import { useAppViewportHeight } from './hooks/useAppViewportHeight';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { PullToRefreshIndicator } from './components/PullToRefreshIndicator';
import { getReloadBlockMessage } from './utils/reloadGuard';
import { useStatusBarScrollToTop } from './hooks/useStatusBarScrollToTop';
import { isIosWebKit } from './utils/mediaVolumeSupport';

function reloadPage() {
  window.location.reload();
}

interface AppLayoutInnerProps {
  sidebarRef: RefObject<HTMLElement | null>;
  headerRef: RefObject<HTMLElement | null>;
}

function AppLayoutInner({ sidebarRef, headerRef }: AppLayoutInnerProps) {
  const location = useLocation();

  const [isNarrowMode, setIsNarrowMode] = useState(() => window.innerWidth < 1024);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => window.innerWidth < 1024);

  useEffect(() => {
    const handler = () => setIsNarrowMode(window.innerWidth < 1024);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);

  useEffect(() => {
    if (isNarrowMode) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- narrow/wide 切替時のサイドバー開閉状態追従
      setIsSidebarCollapsed(true);
    } else {
      setIsSidebarCollapsed(false);
    }
  }, [isNarrowMode]);

  // narrow モードでページ遷移したらサイドメニューを閉じる
  // （スマホでメニューから遷移後に開いたままにならないようにする）
  const closeSidebar = useCallback(() => setIsSidebarCollapsed(true), []);
  // search も含めるのは、カスタムビューの切り替えがクエリだけの変化だから（→ フック側の JSDoc）
  useCloseSidebarOnNavigate(`${location.pathname}${location.search}`, isNarrowMode, closeSidebar);

  const isViewerView = isViewerPath(location.pathname);

  // ビューアー往復時はサイドバー開閉・コンテンツ余白のアニメーションを抑止する
  // （戻った/入った瞬間に確定状態でスナップ表示。通常のハンバーガー操作等では従来通りアニメーションする）
  // ref ではなく state で「直前にコミットされた isViewerView」を保持する
  // （react-hooks/refs は render 中の ref.current 読み取りを禁止するため）
  const [committedIsViewerView, setCommittedIsViewerView] = useState(isViewerView);
  const isViewerBoundary = isViewerView !== committedIsViewerView;
  useEffect(() => {
    // 1回の rAF だけでは、スナップ状態の実際の描画前に復元処理が走ってしまうケースがある
    // （ブラウザの戻る操作(history.go)経由の遷移で発生、pushState 経由の遷移では発生しない）
    // ため、2段の rAF で確実に1フレーム分の描画を挟んでから復元する
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setCommittedIsViewerView(isViewerView);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [isViewerView]);

  // サイドバーの表示条件: ビューアーは全画面なので出さない
  const showSidebar = !isViewerView && !isSidebarCollapsed;

  // ビューアーだけがヘッダーを隠す。ダッシュボードも他ページと同じく常時表示で、
  // 「見せることに集中する」用途は全画面表示モード（ダッシュボード側の機能）で満たす
  const showHeader = !isViewerView;

  // スマホ（タッチ端末かつ narrow）だけ画面下端に主要ページのタブバーを出す。
  // 出ている間はヘッダーのハンバーガーを畳む（「メニュー」タブが同じ役割を持つ）
  // 個人設定の取得を始める（カードやタグの候補は読むだけで取得しない）
  useNewBadgeSetting();
  useTagOrderSetting();
  const isTouchSurface = useTouchSurface();
  const showBottomNav = shouldShowBottomNav({ isTouchSurface, isViewerView });

  // 引っ張って更新: タッチ端末のビューアー以外で、本文の先頭から下へ引くと再読み込みする。
  // インジケーターはずらす中身の先頭に置き、中身と一緒に下がって隙間に見える（→ usePullToRefresh）
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const {
    phase: pullPhase,
    blockedMessage: pullBlockedMessage,
    attachContent: attachPullContent
  } = usePullToRefresh({
    el: scrollEl,
    enabled: isTouchSurface && !isViewerView,
    onRefresh: reloadPage,
    // 未保存の入力・アップロード中は引けても更新しない（→ utils/reloadGuard）
    getBlockedMessage: getReloadBlockMessage
  });

  // iOS のステータスバータップで本文を先頭へ。iOS は window しか戻さないので、文書を 1px 下げて
  // 待ち、外枠は fixed にして見た目を動かさない（→ useStatusBarScrollToTop / index.css）
  const [isIos] = useState(isIosWebKit);
  const statusBarScrollEnabled = isIos && !isViewerView;
  useStatusBarScrollToTop({ el: scrollEl, enabled: statusBarScrollEnabled });

  const sidebarWrapperClass = cn(
    'fixed top-0 left-0 bottom-0 z-50',
    !isViewerBoundary && 'transition-transform duration-300',
    showSidebar ? 'translate-x-0' : '-translate-x-full'
  );

  // サイドバーが表示中かつ wide モード: コンテンツに ml-[250px] を付与
  // narrow モード: コンテンツ幅は固定 (ml-0)、サイドバーは上に被さる
  const contentMarginClass = cn(
    !isViewerBoundary && 'transition-[margin-left] duration-300',
    !isViewerView && !isSidebarCollapsed && !isNarrowMode ? 'ml-[250px]' : 'ml-0'
  );

  // narrow モードでサイドバーが開いている時のバックドロップ
  const showBackdrop = isNarrowMode && showSidebar;

  const headerClass = getHeaderLayoutClass({ isViewerView, showHeader });

  // 作品一覧とゴミ箱は同じヘッダー（検索欄 + 表示・絞り込みドロワー + 選択モードバー）を共有する
  const isContentsListView = resolveContentsListScope(location.pathname) != null;

  // 一覧: 検索欄（+ミニプレイヤー切替）/ その他ページ: PC はアクティブ時のみミニプレイヤーを中央表示。
  // SP は左のパンくず枠がミニプレイヤーとの切り替えを持つ（並べると幅が足りない）
  const miniPlayerActive = useMiniPlayerActive();
  const showLocation = shouldShowHeaderLocation({ isNarrowMode, isContentsListView });
  const centerContent = isContentsListView ? (
    <div className='w-full max-w-2xl'>
      <AppHeaderCenter allowLocation={isNarrowMode} />
    </div>
  ) : miniPlayerActive && !showLocation ? (
    <MiniPlayer variant='header' />
  ) : undefined;

  // 一覧の操作系（表示・絞り込み）は検索欄の隣（中央スロット）へ統合したためここには置かない
  const persistentRight = isNarrowMode ? [] : [<UploadQueueIcon key='upload' />];
  // サーバ側の作業。走っている（または結果が残っている）ときだけ出るので narrow でも見せる。
  // **配列ではなく有無だけを購読する** — 進捗は数秒おきに変わるので、タスク配列を
  // ここで読むと走査中ずっとアプリシェル全体が再レンダリングされる
  const hasBackgroundTask = useBackgroundTaskPresence();
  const rightContent = [
    ...persistentRight,
    ...(hasBackgroundTask ? [<BackgroundTaskIcon key='background' />] : [])
  ];

  // SP の左: 「セクション › ページ ⌄」のパンくず（ミニプレイヤー再生中はボタンで切り替え）。
  // バックグラウンドタスクのアイコンが出ても消さない（走査中だけ表示が揺れないように）
  const leftContent = showLocation ? <HeaderLocationSlot /> : undefined;

  return (
    <div
      className={cn(
        'flex h-[var(--app-height)] bg-background text-foreground overflow-hidden',
        statusBarScrollEnabled && 'fixed inset-x-0 top-0'
      )}
      // バーは fixed で浮くので、本文側でこの変数のぶんを空ける（バーが無ければ 0px）。
      // 空け方は padding ではなく margin（理由は bottomNavMetrics の JSDoc）。
      // ScrollTopButton など下端に置く要素もこの変数を足して重なりを避ける
      style={
        {
          [BOTTOM_NAV_HEIGHT_VAR]: showBottomNav ? BOTTOM_NAV_HEIGHT_VALUE : '0px'
        } as CSSProperties
      }
    >
      {/* バックドロップ (narrow モード + サイドバー開) */}
      {showBackdrop && (
        <div
          className='fixed inset-0 z-40 bg-black/40'
          onClick={() => setIsSidebarCollapsed(true)}
        />
      )}

      {/* 固定サイドバー */}
      <div ref={sidebarRef as RefObject<HTMLDivElement>} className={sidebarWrapperClass}>
        <Sidebar />
      </div>

      {/* 右エリア: ヘッダー + コンテンツ */}
      <div className={cn('flex flex-col flex-1 min-w-0 relative', contentMarginClass)}>
        {/* ヘッダー */}
        <div ref={headerRef as RefObject<HTMLDivElement>} className={headerClass}>
          <Header
            onMenuClick={() => setIsSidebarCollapsed((v) => !v)}
            showMenuButton={!showBottomNav}
            leftContent={leftContent}
            centerContent={centerContent}
            rightContent={rightContent}
          />
        </div>

        {/* メインコンテンツ: ヘッダーは absolute で浮かぶためコンテンツ幅は変化しない */}
        <div
          id='main-scroll-container'
          ref={setScrollEl}
          className={cn(
            'flex-1 overflow-y-auto overscroll-y-contain w-full',
            BOTTOM_NAV_GAP_CLASS,
            !isViewerView && 'pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]'
          )}
        >
          {/* h-full: ページの h-full がこれまでどおりスクロール容器の高さを基準にするため */}
          <div ref={attachPullContent} className='h-full'>
            <PullToRefreshIndicator phase={pullPhase} blockedMessage={pullBlockedMessage} />
            <Outlet />
          </div>
        </div>
      </div>

      {/* スマホ用のボトムタブバー。ビューアーでは出さない（shouldShowBottomNav） */}
      {isTouchSurface && (
        <BottomNav open={showBottomNav} onMenuClick={() => setIsSidebarCollapsed((v) => !v)} />
      )}
    </div>
  );
}

export default function AppLayout() {
  useAppViewportHeight();
  const sidebarRef = useRef<HTMLElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  return (
    <AppProviders sidebarRef={sidebarRef} headerRef={headerRef}>
      <AppLayoutInner sidebarRef={sidebarRef} headerRef={headerRef} />
    </AppProviders>
  );
}

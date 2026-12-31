import { createBrowserRouter } from 'react-router-dom';
import AppLayout from './AppLayout';
import RouteFallback from './components/RouteFallback';
import { unknownPathRoute } from './components/UnknownPathRedirect';
import { AddPageResetBoundary } from './components/add-content/AddPageResetBoundary';
import type { ComponentType } from 'react';

/** 追加ページを「すべてクリア」で作り直せるよう包む（lazy 分割はそのまま） */
function withAddPageReset(Page: ComponentType) {
  return function AddPageWithReset() {
    return (
      <AddPageResetBoundary>
        <Page />
      </AddPageResetBoundary>
    );
  };
}

// ルート単位のコード分割（route.lazy）:
// - AppLayout は動画/音声の永続 Provider をホストするため EAGER のまま
// - route.lazy は遷移中も現在ページを表示し続ける（React.lazy + Suspense と異なりチラつかない）

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    HydrateFallback: RouteFallback,
    children: [
      // ホームの行き先はユーザー設定（/settings の「表示」→「ホーム」）。設定と自分のダッシュボード一覧が
      // 揃うまで待ってから飛ばすので、ここでは静的な Navigate ではなくページを噛ませる
      {
        index: true,
        lazy: async () => ({ Component: (await import('./pages/HomeRedirect')).default })
      },
      {
        path: 'dashboard',
        lazy: async () => ({ Component: (await import('./pages/DashboardPage')).default })
      },
      {
        path: 'dashboard/:dashboardId',
        lazy: async () => ({ Component: (await import('./pages/DashboardPage')).default })
      },
      // プレイリスト（保存された再生キュー）。一覧トップは持たず、
      // サイドバーの節が一覧の役割を果たす
      {
        path: 'playlists/:id',
        lazy: async () => ({ Component: (await import('./pages/PlaylistPage')).default })
      },
      // ブックマークリスト（サイドバーの節が一覧の役割）
      {
        path: 'bookmark-lists/:id',
        lazy: async () => ({ Component: (await import('./pages/BookmarkListPage')).default })
      },
      // コンテンツ一覧・詳細・ビューアー
      {
        path: 'contents',
        lazy: async () => ({ Component: (await import('./pages/ContentsPage')).default })
      },
      {
        path: 'contents/:id',
        lazy: async () => ({ Component: (await import('./pages/ContentsDetailPage')).default })
      },
      {
        path: 'contents/:id/view',
        lazy: async () => ({
          Component: (await import('./pages/ContentsReadPage')).ContentsReadPage
        })
      },
      // 作品追加
      {
        path: 'contents/add/purchase',
        lazy: async () => ({
          Component: withAddPageReset((await import('./pages/AddPurchaseContentPage')).default)
        })
      },
      {
        path: 'contents/add/subscription',
        lazy: async () => ({
          Component: withAddPageReset((await import('./pages/AddSubscriptionContentPage')).default)
        })
      },
      {
        path: 'contents/add/social-media',
        lazy: async () => ({
          Component: withAddPageReset((await import('./pages/AddSocialMediaContentPage')).default)
        })
      },
      // コンテンツ編集
      {
        path: 'contents/:id/edit/purchase',
        lazy: async () => ({
          Component: (await import('./pages/EditPurchaseContentPage')).default
        })
      },
      {
        path: 'contents/:id/edit/subscription',
        lazy: async () => ({
          Component: (await import('./pages/EditSubscriptionContentPage')).default
        })
      },
      {
        path: 'contents/:id/edit/social_media',
        lazy: async () => ({
          Component: (await import('./pages/EditSocialMediaContentPage')).default
        })
      },
      // ごみ箱
      {
        path: 'trash',
        lazy: async () => ({ Component: (await import('./pages/TrashPage')).default })
      },
      // クリエイター / パブリッシャー / シリーズ一覧・個別ページ（閲覧用。マスタ管理は /master/creators 等）
      {
        path: 'creators',
        lazy: async () => ({ Component: (await import('./pages/CreatorsPage')).default })
      },
      {
        path: 'creators/:id',
        lazy: async () => ({ Component: (await import('./pages/CreatorDetailPage')).default })
      },
      // タグ一覧（閲覧用。マスタ管理は /master/tags）
      {
        path: 'tags',
        lazy: async () => ({ Component: (await import('./pages/TagsPage')).default })
      },
      {
        path: 'tags/:id',
        lazy: async () => ({ Component: (await import('./pages/TagDetailPage')).default })
      },
      {
        path: 'publishers',
        lazy: async () => ({ Component: (await import('./pages/PublishersPage')).default })
      },
      {
        path: 'publishers/:id',
        lazy: async () => ({ Component: (await import('./pages/PublisherDetailPage')).default })
      },
      {
        path: 'series',
        lazy: async () => ({ Component: (await import('./pages/SeriesPage')).default })
      },
      {
        path: 'series/:id',
        lazy: async () => ({ Component: (await import('./pages/SeriesDetailPage')).default })
      },
      // ユーザー管理（admin 限定。認可の実体はサーバー側の requireAdmin）
      {
        path: 'admin/users',
        lazy: async () => ({ Component: (await import('./pages/AdminUsersPage')).default })
      },
      // バックアップ（admin 限定。認可の実体はサーバー側の requireAdmin）
      {
        path: 'admin/backup',
        lazy: async () => ({ Component: (await import('./pages/BackupPage')).default })
      },
      // 重複整理（admin 限定。認可の実体はサーバー側の writeGuard）
      {
        path: 'admin/duplicates',
        lazy: async () => ({ Component: (await import('./pages/DuplicatesPage')).default })
      },
      // 一括処理（admin 限定。認可の実体はサーバー側の requireAdmin）
      {
        path: 'admin/bulk-tasks',
        lazy: async () => ({ Component: (await import('./pages/BulkTasksPage')).default })
      },
      // アップロードタスク（進行中と履歴）。一般ユーザーにはサーバーが自分の分だけを返す
      {
        path: 'uploads',
        lazy: async () => ({ Component: (await import('./pages/UploadTasksPage')).default })
      },
      // 採録（ブラウザ拡張の投函。admin 限定。認可の実体はサーバー側の requireAdmin）
      {
        path: 'inbox',
        lazy: async () => ({ Component: (await import('./pages/InboxPage')).default })
      },
      // 決済・プラン・プロフィールをクリエイター単位で取り込む（admin 限定）
      {
        path: 'inbox/creators',
        lazy: async () => ({
          Component: (await import('./pages/InboxCreatorsPage')).default
        })
      },
      // パブリッシャーのプロフィールを Publisher へ結びつける（admin 限定。認可の実体はサーバー側）
      {
        path: 'inbox/publishers',
        lazy: async () => ({
          Component: (await import('./pages/InboxPublishersPage')).default
        })
      },
      // 採録に出てくる未登録のタグを、登録・別名・「出さない」に決める（admin 限定。認可の実体はサーバー側）
      {
        path: 'inbox/tags',
        lazy: async () => ({ Component: (await import('./pages/InboxTagsPage')).default })
      },
      // NAS のフォルダから作品をまとめて取り込む（admin 限定。認可の実体はサーバー側）
      {
        path: 'inbox/folders',
        lazy: async () => ({
          Component: (await import('./pages/InboxFoldersPage')).default
        })
      },
      // 取り込み済みの元ファイルを、中身を確かめてから消す（admin 限定。認可の実体はサーバー側）
      {
        path: 'inbox/folders/cleanup',
        lazy: async () => ({
          Component: (await import('./pages/InboxFolderCleanupPage')).default
        })
      },
      // 採録を既にある作品へまとめて反映する（初回移行が主な用途）
      {
        path: 'inbox/apply',
        lazy: async () => ({ Component: (await import('./pages/InboxApplyPage')).default })
      },
      // マスタ管理
      {
        path: 'master/platforms',
        lazy: async () => ({
          Component: (await import('./pages/MasterPlatformsPage')).MasterPlatformsPage
        })
      },
      {
        path: 'master/series',
        lazy: async () => ({ Component: (await import('./pages/metadata/SeriesTab')).SeriesTab })
      },
      {
        path: 'master/publishers',
        lazy: async () => ({
          Component: (await import('./pages/metadata/PublishersTab')).PublishersTab
        })
      },
      {
        path: 'master/subscription-plans',
        lazy: async () => ({
          Component: (await import('./pages/metadata/SubscriptionPlansTab')).SubscriptionPlansTab
        })
      },
      {
        path: 'master/subscription-contracts',
        lazy: async () => ({
          Component: (await import('./pages/metadata/SubscriptionContractsTab'))
            .SubscriptionContractsTab
        })
      },
      {
        path: 'master/creators',
        lazy: async () => ({
          Component: (await import('./pages/MasterCreatorsPage')).MasterCreatorsPage
        })
      },
      {
        path: 'master/tags',
        lazy: async () => ({ Component: (await import('./pages/MasterTagsPage')).MasterTagsPage })
      },
      {
        path: 'master/tag-cleanup',
        lazy: async () => ({
          Component: (await import('./pages/MasterTagCleanupPage')).MasterTagCleanupPage
        })
      },
      {
        path: 'master/tag-categories',
        lazy: async () => ({
          Component: (await import('./pages/MasterTagCategoriesPage')).MasterTagCategoriesPage
        })
      },
      // F11: 役割マスタ
      {
        path: 'master/creator-types',
        lazy: async () => ({
          Component: (await import('./pages/MasterCreatorTypesPage')).MasterCreatorTypesPage
        })
      },
      // F12: 役割表記の対応表（採録の sourceRole → CreatorType）
      {
        path: 'master/role-aliases',
        lazy: async () => ({
          Component: (await import('./pages/MasterRoleAliasesPage')).MasterRoleAliasesPage
        })
      },
      // ストレージ
      {
        path: 'storage',
        lazy: async () => ({ Component: (await import('./pages/StoragePage')).default })
      },
      // 統計
      {
        path: 'stats',
        lazy: async () => ({ Component: (await import('./pages/StatsPage')).default })
      },
      // 設定
      {
        path: 'settings',
        lazy: async () => ({ Component: (await import('./pages/SettingsPage')).default })
      },
      // どれにも当たらない URL はホームへ（開発者向けの 404 画面を出さない）。必ず最後に置く
      unknownPathRoute
    ]
  }
]);

import {
  Users,
  Building2,
  Library,
  Tag,
  FileText,
  ShoppingCart,
  CalendarSync,
  MessageSquareText,
  BookOpen,
  NotebookText,
  CreditCard,
  FolderTree,
  FolderInput,
  Scissors,
  Contact,
  ArrowRightLeft,
  DatabaseBackup,
  CopyCheck,
  HardDrive,
  ChartColumn,
  Layers,
  Upload,
  Settings,
  type LucideIcon
} from 'lucide-react';
import type { SidebarSectionId } from './sidebarSections';

/**
 * 循環 import を避けるため sidebarSections / sidebarPages の両方から読めるよう独立させた定義。
 * 静的セクション（カタログ / 追加 / マスタ / 管理）の配下ページ定義。
 * ラベル・アイコン・順序は 撤去前の Sidebar の各セクション（PeopleSection 等）と同じ。
 * SP ヘッダーのパンくずが、同じセクションの兄弟ページ一覧に使う。
 */
export interface SectionPage {
  label: string;
  icon: LucideIcon;
  to: string;
  /** exact = pathname 完全一致 / prefix = 配下の詳細ページ（`to/…`）も現在地 */
  match: 'exact' | 'prefix';
  adminOnly?: boolean;
}

const exact = (label: string, icon: LucideIcon, to: string, adminOnly = false): SectionPage => ({
  label,
  icon,
  to,
  match: 'exact',
  ...(adminOnly ? { adminOnly } : {})
});

const prefix = (label: string, icon: LucideIcon, to: string, adminOnly = false): SectionPage => ({
  ...exact(label, icon, to, adminOnly),
  match: 'prefix'
});

/** 動的セクション（dashboard / contents / lists / playlists）は持たない */
export const SECTION_PAGES: Partial<Record<SidebarSectionId, readonly SectionPage[]>> = {
  catalog: [
    prefix('クリエイター', Users, '/creators'),
    prefix('パブリッシャー', Building2, '/publishers'),
    prefix('シリーズ', Library, '/series'),
    prefix('タグ', Tag, '/tags')
  ],
  // 取り込み・作品追加・マスタ編集は admin 限定（サイドバーがセクションごと隠している）
  inbox: [
    prefix('作品', FileText, '/inbox', true),
    prefix('クリエイター', Users, '/inbox/creators', true),
    prefix('パブリッシャー', Building2, '/inbox/publishers', true),
    prefix('タグ', Tag, '/inbox/tags', true),
    prefix('フォルダインポート', FolderInput, '/inbox/folders', true)
  ],
  add: [
    exact('買い切り', ShoppingCart, '/contents/add/purchase', true),
    exact('サブスクリプション', CalendarSync, '/contents/add/subscription', true),
    exact('ソーシャルメディア', MessageSquareText, '/contents/add/social-media', true)
  ],
  master: [
    exact('プラットフォーム', Building2, '/master/platforms', true),
    exact('シリーズ', BookOpen, '/master/series', true),
    exact('パブリッシャー', Users, '/master/publishers', true),
    exact('サブスクプラン', NotebookText, '/master/subscription-plans', true),
    exact('サブスク契約', CreditCard, '/master/subscription-contracts', true),
    exact('クリエイター', Users, '/master/creators', true),
    exact('タグカテゴリー', FolderTree, '/master/tag-categories', true),
    exact('タグ', Tag, '/master/tags', true),
    exact('タグ棚卸し', Scissors, '/master/tag-cleanup', true),
    exact('役割', Contact, '/master/creator-types', true),
    exact('役割の対応表', ArrowRightLeft, '/master/role-aliases', true)
  ],
  // ストレージ・統計・設定は admin セクション内だが全員に見せる
  admin: [
    exact('ユーザー管理', Users, '/admin/users', true),
    exact('バックアップ', DatabaseBackup, '/admin/backup', true),
    exact('重複整理', CopyCheck, '/admin/duplicates', true),
    exact('ストレージ', HardDrive, '/storage'),
    exact('統計', ChartColumn, '/stats'),
    exact('一括処理', Layers, '/admin/bulk-tasks', true),
    // 書き込み（アップロード）は admin だけなので admin 限定。URL を直接開けば一般ユーザーにも自分の分が見える
    exact('アップロードタスク', Upload, '/uploads', true),
    exact('設定', Settings, '/settings')
  ]
};

export function isPageActive(page: SectionPage, pathname: string): boolean {
  if (pathname === page.to) return true;
  return page.match === 'prefix' && pathname.startsWith(`${page.to}/`);
}

/**
 * 現在地のページ。`isPageActive` が当たるもののうち `to` が最長の 1 件だけ返す
 * （/inbox/creators で /inbox も当たっても、光るのはクリエイターだけにする）
 */
export function findActivePage(
  pages: readonly SectionPage[],
  pathname: string
): SectionPage | null {
  return pages
    .filter((p) => isPageActive(p, pathname))
    .reduce<SectionPage | null>(
      (best, p) => (!best || p.to.length > best.to.length ? p : best),
      null
    );
}

export function visiblePages(pages: readonly SectionPage[], isAdmin: boolean): SectionPage[] {
  return pages.filter((p) => isAdmin || !p.adminOnly);
}

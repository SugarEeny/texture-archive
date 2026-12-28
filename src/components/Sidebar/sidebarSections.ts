import {
  LayoutDashboard,
  LibraryBig,
  Folder,
  ListMusic,
  Bookmark,
  Compass,
  PlusCircle,
  Inbox,
  Database,
  ShieldCheck,
  type LucideIcon
} from 'lucide-react';
import { isListOrigin } from '../../utils/contentListQuery';
import { SECTION_PAGES, isPageActive } from './sectionPageDefs';

/**
 * サイドバーのアコーディオンルート定義。
 *
 * ここには「ルートそのもの」の情報だけを置き、リンク本体は持たない
 * （ダッシュボード / マイリスト / カスタムビューは API 由来の動的リストで、
 * 「すべての作品」は子アイテムを抱える特殊な行のため、配列には収まらない）。
 */

export type SidebarSectionId =
  | 'dashboard'
  | 'contents'
  | 'lists'
  | 'playlists'
  | 'bookmarkLists'
  | 'catalog'
  | 'inbox'
  | 'add'
  | 'master'
  | 'admin';

export interface SidebarSectionMeta {
  id: SidebarSectionId;
  label: string;
  /** SP ヘッダーのパンくず用の短い名前 */
  shortLabel: string;
  icon: LucideIcon;
  /** 保存値が無いときの開閉。リンク数の多い admin 専用の add / master だけ畳んでおく */
  defaultOpen: boolean;
  /**
   * 現在地がこのルートに属するか。保存値が無いときの初期展開と、
   * 畳んでいるときにルート行へ現在地を出すかの判定に使う。
   *
   * 後者があるので pathname だけでは足りない。マイリストとコンテンツは
   * どちらも `/contents` で、どちらが現在地かはクエリのマーカーで決まる。
   */
  matches: (pathname: string, search: string) => boolean;
}

/** 作品詳細（`/contents/123`）。追加ページ `/contents/add/*` は別セクションなので外す */
const isContentDetail = (p: string): boolean =>
  p.startsWith('/contents/') && !p.startsWith('/contents/add');

/**
 * 取り込みの画面（`/inbox`・`/inbox/creators`・`/inbox/apply`）。
 * 独立したセクション「取り込み」の現在地判定。どの種類のページも同じセクションに属する
 */
export const isInboxPath = (p: string): boolean => p === '/inbox' || p.startsWith('/inbox/');

/** id 引きできるよう Record で持つ。表示順は `SIDEBAR_SECTION_ORDER` 側で決める */
export const SIDEBAR_SECTIONS: Record<SidebarSectionId, SidebarSectionMeta> = {
  dashboard: {
    id: 'dashboard',
    label: 'ダッシュボード',
    shortLabel: 'ダッシュボード',
    icon: LayoutDashboard,
    defaultOpen: true,
    matches: (p) => p.startsWith('/dashboard')
  },
  contents: {
    id: 'contents',
    label: '作品',
    shortLabel: '作品',
    icon: LibraryBig,
    defaultOpen: true,
    // ゴミ箱は論理削除された作品の置き場なので「作品」の一員。
    // マイリストの行から開いているときは現在地がそちらなので譲る（一覧でリスト
    // 絞り込みをかけただけなら現在地は「すべての作品」のままなので譲らない）。
    // 作品詳細もマーカーを引き継ぐので一覧と同じ規則で判定する
    matches: (p, s) => {
      if (p === '/contents' || isContentDetail(p)) return !isListOrigin(new URLSearchParams(s));
      return p === '/trash';
    }
  },
  lists: {
    id: 'lists',
    label: 'マイリスト',
    shortLabel: 'マイリスト',
    icon: Folder,
    defaultOpen: true,
    // マイリストが現在地なのは、その行から開いたときだけ。一覧でリスト絞り込みを
    // かけた場合は URL の形が同じでも現在地は「すべての作品」側にある。
    // その行から開いた作品の詳細ページも、マーカーを引き継ぐ限りマイリストの現在地
    matches: (p, s) =>
      (p === '/contents' || isContentDetail(p)) && isListOrigin(new URLSearchParams(s))
  },
  playlists: {
    id: 'playlists',
    label: 'プレイリスト',
    shortLabel: 'プレイリスト',
    icon: ListMusic,
    defaultOpen: true,
    // プレイリストは専用ページを持つので pathname だけで決まる。
    // マイリスト（/contents の絞り込み）とはパスが重ならないため matches は排他になる
    // — 重ねると resolveSidebarSection が先に宣言された節の名前を返し、
    // ヘッダー左のページ名とサイドバーのハイライトが食い違う
    matches: (p) => p.startsWith('/playlists')
  },
  bookmarkLists: {
    id: 'bookmarkLists',
    label: 'ブックマークリスト',
    shortLabel: 'ブックマーク',
    icon: Bookmark,
    defaultOpen: true,
    // 専用ページ `/bookmark-lists/:id` を持つので pathname だけで決まる（playlists と同じ理由で排他）
    matches: (p) => p.startsWith('/bookmark-lists')
  },
  catalog: {
    id: 'catalog',
    label: 'カタログ',
    shortLabel: 'カタログ',
    icon: Compass,
    defaultOpen: true,
    matches: (p) =>
      p.startsWith('/creators') ||
      p.startsWith('/publishers') ||
      p.startsWith('/series') ||
      // 閲覧用のタグ。マスタの '/master/tags' は先頭が違うので掛からない
      p === '/tags' ||
      p.startsWith('/tags/')
  },
  inbox: {
    id: 'inbox',
    label: '取り込み',
    shortLabel: '取り込み',
    icon: Inbox,
    defaultOpen: true,
    matches: isInboxPath
  },
  add: {
    id: 'add',
    label: '作品追加',
    shortLabel: '追加',
    icon: PlusCircle,
    defaultOpen: false,
    matches: (p) => p.startsWith('/contents/add')
  },
  master: {
    id: 'master',
    label: 'マスターデータ管理',
    shortLabel: 'マスタ',
    icon: Database,
    defaultOpen: false,
    matches: (p) => p.startsWith('/master')
  },
  admin: {
    id: 'admin',
    label: '管理',
    shortLabel: '管理',
    icon: ShieldCheck,
    defaultOpen: true,
    // ページ定義（SECTION_PAGES.admin）から作る。ページを足してもここを直し忘れない
    matches: (p) => (SECTION_PAGES.admin ?? []).some((page) => isPageActive(page, p))
  }
};

/**
 * 現在地が属するセクションを返す。どのセクションにも属さなければ null。
 *
 * SP ヘッダーのパンくず（`resolveNavLocation`）がこれを使う。**判定は各セクションの `matches` を
 * 再利用する** — 同じ URL 体系に現在地判定を2つ持つと、片方だけ直したときにヘッダーと
 * サイドバーで名前が食い違う（BottomNav が同じ理由で `matches` を使い回している →
 * `BottomNav/bottomNavActive.ts`）。
 *
 * セクションの `matches` は互いに排他なので、最初に一致したものを採ればよい。
 */
export function resolveSidebarSection(pathname: string, search: string): SidebarSectionMeta | null {
  return Object.values(SIDEBAR_SECTIONS).find((s) => s.matches(pathname, search)) ?? null;
}

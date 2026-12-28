import { Home, Trash2 } from 'lucide-react';
import type { CustomView } from '../../types/customView';
import { buildViewSearch } from '../../utils/customViewQuery';
import { getViewIcon } from '../../utils/viewIcons';
import {
  resolveNavLocation,
  type NavLocation,
  type SectionPage,
  type SectionPageGroup
} from './sidebarPages';

/**
 * 「作品」セクション（すべて / カスタムビュー / ゴミ箱）のパンくず用定義。
 * 静的セクションと違い、ビューが動的なので SECTION_PAGES ではなくここで組む。
 * ラベル・アイコン・権限はサイドバー（Sidebar.tsx）と同じ。
 */
export const CONTENTS_ALL_PAGE: SectionPage = {
  label: 'すべての作品',
  icon: Home,
  to: '/contents',
  match: 'exact'
};

/** ゴミ箱の操作（復元・完全削除）は admin 限定なのでサイドバーと同じく導線ごと隠す */
export const CONTENTS_TRASH_PAGE: SectionPage = {
  label: 'ゴミ箱',
  icon: Trash2,
  to: '/trash',
  match: 'exact',
  adminOnly: true
};

function viewToPage(view: CustomView): SectionPage {
  return {
    label: view.name,
    icon: getViewIcon(view.icon),
    to: `/contents?${buildViewSearch(view)}`,
    match: 'exact'
  };
}

export function buildContentsPageGroups(views: readonly CustomView[]): SectionPageGroup[] {
  const groups: SectionPageGroup[] = [{ pages: [CONTENTS_ALL_PAGE] }];
  if (views.length > 0) groups.push({ label: 'カスタムビュー', pages: views.map(viewToPage) });
  groups.push({ pages: [CONTENTS_TRASH_PAGE] });
  return groups;
}

/**
 * resolveNavLocation の contents 版。セクションは元の判定に任せ、contents だけ
 * ページ（すべて / ビュー / ゴミ箱）と groups を補う。マイリスト経由・他セクションはそのまま返す。
 * views が null（未取得）の間、ビュー指定の /contents は page を決めない（ハイライトが飛ばないように）。
 */
export function resolveContentsNavLocation(
  pathname: string,
  search: string,
  views: readonly CustomView[] | null
): NavLocation | null {
  const base = resolveNavLocation(pathname, search);
  if (!base || base.section.id !== 'contents') return base;
  const groups = buildContentsPageGroups(views ?? []);
  return { ...base, page: pickPage(pathname, search, views), groups };
}

function pickPage(
  pathname: string,
  search: string,
  views: readonly CustomView[] | null
): SectionPage | null {
  if (pathname === '/trash') return CONTENTS_TRASH_PAGE;
  if (pathname !== '/contents') return null;
  const viewId = new URLSearchParams(search).get('view');
  if (!viewId) return CONTENTS_ALL_PAGE;
  if (!views) return null;
  const view = views.find((v) => v.id === viewId);
  return view ? viewToPage(view) : CONTENTS_ALL_PAGE;
}

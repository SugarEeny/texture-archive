import { resolveSidebarSection, type SidebarSectionMeta } from './sidebarSections';
import {
  SECTION_PAGES,
  findActivePage,
  isPageActive,
  visiblePages,
  type SectionPage
} from './sectionPageDefs';

export { SECTION_PAGES, findActivePage, isPageActive, visiblePages, type SectionPage };

/** パンくずのメニューで区切り線の内側にまとまるページ群。label があれば節見出しを出す */
export interface SectionPageGroup {
  label?: string;
  pages: readonly SectionPage[];
}

export interface NavLocation {
  section: SidebarSectionMeta;
  page: SectionPage | null;
  pages: readonly SectionPage[];
  /** 区切り線・節見出しが要るセクションだけ指定する。無ければ pages 1 グループ扱い */
  groups?: readonly SectionPageGroup[];
  /** ページの to をキーにした件数（メニューの項目の右端に出す）。無ければ出さない */
  badges?: Readonly<Record<string, number>>;
  /** 未処理があるとき true（ページ名ボタンの ⌄ に点を出す） */
  attention?: boolean;
}

/**
 * 現在地のセクションとページを解決する。セクションは `matches` が最初に一致したもの
 * （`resolveSidebarSection`）、ページは `to` が最長で一致したもの。
 * search はセクション判定にだけ使う。どのセクションにも属さなければ null。
 */
export function resolveNavLocation(pathname: string, search: string): NavLocation | null {
  const section = resolveSidebarSection(pathname, search);
  if (!section) return null;
  const pages = SECTION_PAGES[section.id] ?? [];
  const page = findActivePage(pages, pathname);
  return { section, page, pages };
}

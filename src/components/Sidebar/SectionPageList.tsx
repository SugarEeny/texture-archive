import React from 'react';
import { NavItem } from './NavItem';
import { findActivePage, visiblePages, type SectionPage } from './sidebarPages';

interface Props {
  pages: readonly SectionPage[];
  pathname: string;
  navigate: (path: string) => void;
  isAdmin: boolean;
  /** ページの to をキーにした件数。無い・0 の行にはバッジを出さない */
  badges?: Record<string, number>;
}

/** 静的セクションの配下ページを定義の配列から描く。admin 専用ページは一般ユーザーには出さない */
export const SectionPageList: React.FC<Props> = ({
  pages,
  pathname,
  navigate,
  isAdmin,
  badges
}) => {
  const activePage = findActivePage(pages, pathname);
  return (
    <>
      {visiblePages(pages, isAdmin).map((page) => {
        const Icon = page.icon;
        return (
          <NavItem
            key={page.to}
            icon={<Icon size={16} />}
            label={page.label}
            active={page === activePage}
            badge={badges?.[page.to]}
            onClick={() => navigate(page.to)}
          />
        );
      })}
    </>
  );
};

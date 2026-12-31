import type { InboxCountsResponse } from '../../services/api/inboxPlansApi';
import type { NavLocation } from './sidebarPages';
import { SECTION_PAGES, findActivePage } from './sectionPageDefs';

/**
 * 取り込みの配下ページと「まだ片付いていない件数」の種類の対応。
 * 汎用の SectionPage に件数の知識を持たせないよう、取り込み専用の表をここに置く
 * （網羅していることはテストで固定。フォルダからの取り込みは、片付ける「届いたもの」が無いので件数を持たない。
 * タグは、決めなくてよいものが多く残り続けるので、印を出さない）
 */
export const INBOX_COUNT_KEY: Readonly<Record<string, keyof InboxCountsResponse>> = {
  '/inbox': 'metadata',
  '/inbox/creators': 'creators',
  '/inbox/publishers': 'publishers'
};

/** ページの to をキーにした件数（サイドバー・パンくずのメニューのバッジ用）。件数が無ければ空 */
export function inboxBadges(counts: InboxCountsResponse | null): Record<string, number> {
  if (!counts) return {};
  return Object.fromEntries(Object.entries(INBOX_COUNT_KEY).map(([to, key]) => [to, counts[key]]));
}

/**
 * 今見ていない種類に未処理があるか（畳んだサイドバーの行・パンくずの点）。
 * 見ている種類は件数がページ上で見えているので除く。取り込みの外では全種類が対象
 */
export function hasUnseenInbox(counts: InboxCountsResponse | null, pathname: string): boolean {
  if (!counts) return false;
  const active = findActivePage(SECTION_PAGES.inbox ?? [], pathname);
  const seen = active ? INBOX_COUNT_KEY[active.to] : undefined;
  return Object.values(INBOX_COUNT_KEY).some((key) => key !== seen && counts[key] > 0);
}

/** パンくずの現在地に取り込みの件数バッジと未処理の点を足す */
export function withInboxBadges(
  location: NavLocation,
  counts: InboxCountsResponse | null,
  pathname: string
): NavLocation {
  return {
    ...location,
    badges: inboxBadges(counts),
    attention: hasUnseenInbox(counts, pathname)
  };
}

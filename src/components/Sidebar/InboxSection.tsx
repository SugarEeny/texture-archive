import { useInboxCountsSnapshot } from '../../hooks/inbox/useInboxCounts';
import { SidebarSection } from './SidebarSection';
import { SectionPageList } from './SectionPageList';
import { SECTION_PAGES } from './sidebarPages';
import { hasUnseenInbox, inboxBadges } from './inboxSectionPages';
import type { SidebarSectionId } from './sidebarSections';

interface Props {
  id: SidebarSectionId;
  open: boolean;
  activeInside?: boolean;
  onToggle: () => void;
  pathname: string;
  navigate: (path: string) => void;
  isAdmin: boolean;
}

/**
 * サイドバーの「取り込み」。子の行に件数バッジ、畳んだ行に未処理の点を添える。
 * admin 専用の位置にだけ置かれるので、件数は常に取得する（呼び出し側が isAdmin で出し分ける）
 */
export function InboxSection({ pathname, navigate, isAdmin, ...section }: Props) {
  const counts = useInboxCountsSnapshot(true);
  return (
    <SidebarSection {...section} indicator={hasUnseenInbox(counts, pathname)}>
      <SectionPageList
        pages={SECTION_PAGES.inbox ?? []}
        pathname={pathname}
        navigate={navigate}
        isAdmin={isAdmin}
        badges={inboxBadges(counts)}
      />
    </SidebarSection>
  );
}

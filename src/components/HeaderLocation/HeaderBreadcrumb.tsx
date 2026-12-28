import { ChevronRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { visiblePages, type NavLocation } from '../Sidebar/sidebarPages';
import { HeaderPageMenu } from './HeaderPageMenu';

interface Props {
  location: NavLocation;
}

/**
 * SP ヘッダー左の「セクション › ページ ⌄」。セクション名は押せない文字。
 * 溢れたらセクション名を先に畳み、その後でページ名を省略する。
 * 動的セクション（page なし）や表示できる兄弟が無いときはセクション名だけ。
 */
export function HeaderBreadcrumb({ location }: Props) {
  const { isAdmin } = useAuth();
  const { section, page, pages, badges, attention } = location;
  const groups = location.groups ?? [{ pages }];
  const visibleCount = groups.reduce((n, g) => n + visiblePages(g.pages, isAdmin).length, 0);
  const canMenu = page !== null && visibleCount > 0;

  if (!canMenu) {
    return (
      <div className='min-w-0 flex-1'>
        <span className='block truncate text-sm font-semibold text-muted-foreground'>
          {section.shortLabel}
        </span>
      </div>
    );
  }

  const lead = (
    <>
      <span className='min-w-[1.2em] shrink-[100] truncate text-sm font-medium text-muted-foreground'>
        {section.shortLabel}
      </span>
      <ChevronRight className='size-3.5 shrink-0 text-muted-foreground' />
    </>
  );
  return (
    <div className='flex min-w-0 flex-1'>
      <HeaderPageMenu
        lead={lead}
        section={section}
        page={page}
        groups={groups}
        isAdmin={isAdmin}
        badges={badges}
        attention={attention}
      />
    </div>
  );
}

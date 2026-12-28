import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '../ui/popover';
import { cn } from '@/lib/utils';
import type { SidebarSectionMeta } from '../Sidebar/sidebarSections';
import { CountBadge } from '../common/CountBadge';
import { visiblePages, type SectionPage, type SectionPageGroup } from '../Sidebar/sidebarPages';

interface Props {
  /** ページ名ボタンの手前に並べる部分（セクション名と区切り）。Popover の基準は lead を含む行全体 */
  lead: ReactNode;
  section: SidebarSectionMeta;
  page: SectionPage;
  groups: readonly SectionPageGroup[];
  isAdmin: boolean;
  /** ページの to をキーにした件数。項目の右端に出す */
  badges?: Readonly<Record<string, number>>;
  /** 未処理あり。ページ名ボタンの ⌄ に点を出す */
  attention?: boolean;
}

/**
 * SP ヘッダーのパンくずのページ名ボタンと、同じセクションの兄弟ページの Popover。
 * 開いている間はヘッダーより下を暗幕で覆う（portal で body 直下へ出し、押すと閉じる）。
 * 暗幕 z-1000 < Popover z-1001（QueuePopover 等と同じ）。
 */
export function HeaderPageMenu({ lead, section, page, groups, isAdmin, badges, attention }: Props) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const shown = groups
    .map((g) => ({ label: g.label, pages: visiblePages(g.pages, isAdmin) }))
    .filter((g) => g.pages.length > 0);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {open &&
        createPortal(
          <div
            data-testid='header-page-menu-scrim'
            className='fixed inset-x-0 bottom-0 top-16 z-1000 bg-black/40'
            onClick={close}
          />,
          document.body
        )}
      <PopoverAnchor asChild>
        <div className='flex min-w-0 items-center gap-1'>
          {lead}
          <PopoverTrigger asChild>
            <button
              type='button'
              className={cn(
                'flex h-11 min-w-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-foreground',
                open && 'bg-accent'
              )}
            >
              <span className='truncate'>{page.label}</span>
              <span className='relative shrink-0'>
                <ChevronDown
                  className={cn(
                    'size-4 text-muted-foreground transition-transform',
                    open && 'rotate-180'
                  )}
                />
                {attention && (
                  <span
                    data-testid='attention-dot'
                    className='absolute -right-[3px] -top-[3px] size-2.5 rounded-full bg-primary ring-2 ring-card'
                  />
                )}
              </span>
              {attention && <span className='sr-only'>（未処理あり）</span>}
            </button>
          </PopoverTrigger>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align='start'
        collisionPadding={8}
        className='z-1001 w-70 max-w-[calc(100vw-1rem)] max-h-(--radix-popover-content-available-height) overflow-y-auto rounded-xl p-2 shadow-overlay'
      >
        <div className='px-3 pb-1 pt-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground'>
          {section.shortLabel}
        </div>
        <nav className='flex flex-col gap-0.5'>
          {shown.map((g, i) => (
            <div key={g.label ?? i} className='flex flex-col gap-0.5'>
              {i > 0 && <div role='separator' className='mx-1 my-1.5 h-px bg-border' />}
              {g.label && (
                <div className='px-3 pb-1 pt-1 text-[11px] font-bold tracking-[0.08em] text-muted-foreground'>
                  {g.label}
                </div>
              )}
              {g.pages.map((p) => (
                <PageLink
                  key={p.to}
                  page={p}
                  active={p.to === page.to}
                  count={badges?.[p.to] ?? 0}
                  onNavigate={close}
                />
              ))}
            </div>
          ))}
        </nav>
      </PopoverContent>
    </Popover>
  );
}

function PageLink({
  page,
  active,
  count,
  onNavigate
}: {
  page: SectionPage;
  active: boolean;
  count: number;
  onNavigate: () => void;
}) {
  const Icon = page.icon;
  return (
    <Link
      to={page.to}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-11 items-center gap-3 rounded-lg px-3 text-sm',
        active ? 'bg-primary-soft font-semibold text-primary' : 'hover:bg-accent'
      )}
    >
      <Icon className={cn('size-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground')} />
      <span className='truncate'>{page.label}</span>
      <span className='ml-auto'>
        <CountBadge count={count} active={active} />
      </span>
    </Link>
  );
}

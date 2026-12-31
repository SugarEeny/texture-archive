import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** undefined は「全て」、null は「未分類」のように、id を持たないタブにも使える */
type TabId = string | number | null | undefined;

export interface CandidateTab<Id extends TabId> {
  id: Id;
  name: string;
}

interface Props<Id extends TabId> {
  /** 省略すると候補だけの箱になる */
  tabs?: readonly CandidateTab<Id>[];
  selectedTabId?: Id;
  onTabChange?: (id: Id) => void;
  /** 候補が無いとき（children の代わりに出す）。候補があるなら null */
  emptyText: string | null;
  children: ReactNode;
}

const NO_TABS: readonly never[] = [];

/**
 * 選ぶ候補を並べる箱。候補が何件あっても画面を伸ばさず、箱の中でスクロールする。
 * 分類で切り替えられる候補なら上にタブを付ける（タブで高さが変わらないよう、そのときは高さを固定する）。
 */
export function CandidateBox<Id extends TabId>({
  tabs = NO_TABS,
  selectedTabId,
  onTabChange,
  emptyText,
  children
}: Props<Id>) {
  const hasTabs = tabs.length > 0;
  return (
    <div className='border border-border rounded-xl overflow-hidden'>
      {hasTabs && (
        <TabBar tabs={tabs} selectedId={selectedTabId} onChange={(id) => onTabChange?.(id)} />
      )}
      <div
        className={cn(
          'px-3 py-2 overflow-y-auto',
          hasTabs ? 'border-t border-border h-48' : 'max-h-48'
        )}
      >
        {emptyText === null ? (
          <div className='flex flex-wrap gap-1.5'>{children}</div>
        ) : (
          <p className='text-xs text-muted-foreground'>{emptyText}</p>
        )}
      </div>
    </div>
  );
}

function TabBar<Id extends TabId>({
  tabs,
  selectedId,
  onChange
}: {
  tabs: readonly CandidateTab<Id>[];
  selectedId: Id | undefined;
  onChange: (id: Id) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      el.scrollLeft += e.deltaX !== 0 ? e.deltaX : e.deltaY;
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const selected = el.querySelector<HTMLElement>('[data-selected="true"]');
    if (!selected) return;
    const elLeft = selected.offsetLeft;
    const elRight = selected.offsetLeft + selected.offsetWidth;
    if (elLeft < el.scrollLeft) {
      el.scrollLeft = elLeft;
    } else if (elRight > el.scrollLeft + el.clientWidth) {
      el.scrollLeft = elRight - el.clientWidth;
    }
  }, [selectedId]);

  function moveTab(direction: -1 | 1) {
    const idx = tabs.findIndex((tab) => tab.id === selectedId);
    const next = Math.max(0, Math.min(tabs.length - 1, idx + direction));
    onChange(tabs[next].id);
  }

  return (
    <div className='flex items-center border-b border-border'>
      <button
        type='button'
        className='shrink-0 px-1.5 h-8 text-muted-foreground hover:text-foreground transition-colors'
        onClick={() => moveTab(-1)}
        aria-label='左にスクロール'
      >
        <ChevronLeft className='w-4 h-4' />
      </button>
      <div
        ref={scrollRef}
        className='flex-1 flex gap-0.5 overflow-x-auto no-scrollbar py-1 relative'
      >
        {tabs.map((tab) => (
          <button
            key={tab.id === undefined ? '__all' : tab.id === null ? '__uncategorized' : tab.id}
            type='button'
            data-selected={String(selectedId === tab.id)}
            onClick={() => onChange(tab.id)}
            className={cn(
              // タブバーなので、アクティブは §6.3-3 の「選択中」= bg-primary-soft + text-primary。
              // 未選択のホバーは「押すと選ばれる」予告なので §6.1 の primary 系（下段のタグと同じ作法）
              'shrink-0 text-xs h-6 px-3 rounded-sm transition-colors',
              selectedId === tab.id
                ? 'bg-primary-soft text-primary'
                : 'text-muted-foreground hover:bg-primary/10 hover:text-primary'
            )}
          >
            {tab.name}
          </button>
        ))}
      </div>
      <button
        type='button'
        className='shrink-0 px-1.5 h-8 text-muted-foreground hover:text-foreground transition-colors'
        onClick={() => moveTab(1)}
        aria-label='右にスクロール'
      >
        <ChevronRight className='w-4 h-4' />
      </button>
    </div>
  );
}

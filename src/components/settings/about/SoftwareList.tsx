import { useMemo, type ComponentProps } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { Virtuoso } from 'react-virtuoso';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { LicenseEntry, LicenseIndex } from '@/types/licenses';
import { buildLicenseRows, type LicenseRow } from '@/utils/licenseRows';

/** 見出しも同じ高さにして fixedItemHeight を使う */
const ROW_HEIGHT = 44;

interface Props extends Pick<ComponentProps<'div'>, 'className'> {
  index: LicenseIndex;
  query: string;
  onQueryChange: (query: string) => void;
  selected: LicenseEntry | null;
  onSelect: (entry: LicenseEntry) => void;
}

interface EntryRowProps {
  entry: LicenseEntry;
  selected: boolean;
  onSelect: (entry: LicenseEntry) => void;
}

function EntryRow({ entry, selected, onSelect }: EntryRowProps) {
  return (
    <button
      type='button'
      aria-current={selected || undefined}
      onClick={() => onSelect(entry)}
      style={{ height: ROW_HEIGHT }}
      className={cn(
        'flex w-full items-center gap-3 border-b border-border px-3 text-left',
        selected ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
      )}
    >
      <span className='min-w-0 flex-1'>
        <span className='block truncate text-sm font-medium' title={entry.name}>
          {entry.name}
        </span>
        <span className={cn('block truncate text-xs', !selected && 'text-muted-foreground')}>
          {[entry.version, entry.license].filter(Boolean).join(' · ')}
        </span>
      </span>
      <ChevronRight className='size-4 shrink-0 text-muted-foreground md:hidden' aria-hidden />
    </button>
  );
}

/** 検索欄と、同梱・npm パッケージの一覧（約 1,000 行なので仮想化する） */
export function SoftwareList({
  index,
  query,
  onQueryChange,
  selected,
  onSelect,
  className
}: Props) {
  const rows = useMemo(() => buildLicenseRows(index, query), [index, query]);
  const renderRow = (_i: number, row: LicenseRow) =>
    row.kind === 'heading' ? (
      <div
        style={{ height: ROW_HEIGHT }}
        className='flex items-end px-3 pb-1 text-[11px] font-bold tracking-[0.08em] text-muted-foreground'
      >
        {row.label}
      </div>
    ) : (
      <EntryRow entry={row.entry} selected={row.entry === selected} onSelect={onSelect} />
    );

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className='relative m-3 mb-0 shrink-0'>
        <Search className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
        <Input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder='名前で検索'
          aria-label='名前で検索'
          className='rounded-lg pl-9'
        />
      </div>
      <div className='min-h-0 flex-1'>
        {rows.length === 0 ? (
          <p className='py-12 text-center text-sm text-muted-foreground'>
            一致するものがありません
          </p>
        ) : (
          <Virtuoso
            data={rows}
            style={{ height: '100%' }}
            fixedItemHeight={ROW_HEIGHT}
            computeItemKey={(_i, row) => row.key}
            itemContent={renderRow}
          />
        )}
      </div>
    </div>
  );
}

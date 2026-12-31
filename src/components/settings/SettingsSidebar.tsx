import { useState, type RefObject } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { SettingsNav } from './SettingsNav';
import { SettingsSearchResults } from './SettingsSearchResults';
import type { SettingsCategory } from './settingsNavigation';
import { searchSettings, type SettingsSearchResult } from './settingsSearch';

interface Props {
  categories: SettingsCategory[];
  isAdmin: boolean;
  initialOpenIds: ReadonlySet<string>;
  currentEntryId: string;
  searchRef: RefObject<HTMLInputElement | null>;
  onSelectEntry: (entryId: string) => void;
  onSelectResult: (result: SettingsSearchResult) => void;
  className?: string;
}

/**
 * 設定の左側。検索欄（固定）と、その下の一覧（スクロール）。
 * 検索している間は一覧を結果に差し替える。見出しの開閉はここが持つので、検索をやめると元の開閉に戻る。
 */
export function SettingsSidebar({
  categories,
  isAdmin,
  initialOpenIds,
  currentEntryId,
  searchRef,
  onSelectEntry,
  onSelectResult,
  className
}: Props) {
  const [openIds, setOpenIds] = useState(initialOpenIds);
  const [query, setQuery] = useState('');

  const toggle = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const clear = () => {
    setQuery('');
    searchRef.current?.focus();
  };

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className='relative shrink-0 p-2 max-md:border-b max-md:border-border max-md:px-4 max-md:py-3'>
        <Search
          className='pointer-events-none absolute top-1/2 left-5 size-4 -translate-y-1/2 text-muted-foreground max-md:left-7'
          aria-hidden
        />
        <Input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='設定を検索'
          aria-label='設定を検索'
          autoComplete='off'
          className='rounded-lg px-9'
        />
        {query !== '' && (
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label='検索をクリア'
            onClick={clear}
            className='absolute top-1/2 right-3 size-7 -translate-y-1/2 text-muted-foreground max-md:right-5'
          >
            <X className='size-4' />
          </Button>
        )}
      </div>
      <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain'>
        {query.trim() !== '' ? (
          <SettingsSearchResults
            query={query.trim()}
            results={searchSettings(categories, query, isAdmin)}
            onSelect={onSelectResult}
            onClear={clear}
          />
        ) : (
          <SettingsNav
            categories={categories}
            openIds={openIds}
            currentEntryId={currentEntryId}
            onToggle={toggle}
            onSelect={onSelectEntry}
          />
        )}
      </div>
    </div>
  );
}

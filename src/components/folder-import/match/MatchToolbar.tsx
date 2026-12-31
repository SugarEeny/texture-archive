import { ChevronDown } from 'lucide-react';
import { InboxSearchInput } from '@/components/inbox/InboxSearchInput';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

import type { FolderImportSort } from '@/types/folderImport';
import { MatchSortSelect } from './MatchSortSelect';

export interface MatchAction {
  label: string;
  onSelect: () => void;
}

interface Props {
  q: string;
  onSearch: (q: string) => void;
  sort: FolderImportSort;
  onSort: (sort: FolderImportSort) => void;
  /** 取り込みの対象になっている件数（絞り込みの中で） */
  targetCount: number;
  /** 「新規登録へ回す」ために選んでいる件数 */
  pickCount: number;
  /** いまの区分でまとめてできること */
  bulkActions: readonly MatchAction[];
  /** 選んでいるものにできること */
  pickActions: readonly MatchAction[];
  busy: boolean;
  narrow: boolean;
}

/** 検索欄と、まとめて選ぶ操作。SP では操作を 1 つのメニューにまとめる */
export function MatchToolbar({
  q,
  onSearch,
  sort,
  onSort,
  targetCount,
  pickCount,
  bulkActions,
  pickActions,
  busy,
  narrow
}: Props) {
  const actions = pickCount > 0 ? pickActions : bulkActions;
  return (
    <div className='flex flex-col gap-2'>
      <div className='flex flex-wrap items-center gap-2'>
        <InboxSearchInput
          q={q}
          onCommit={onSearch}
          placeholder='題名・パス・ID で絞り込み'
          className='w-72 max-lg:w-full'
        />
        <MatchSortSelect value={sort} onChange={onSort} />
        <p
          role='status'
          // 狭い幅では、並び順とまとめ操作の下に 1 行で出す（間に挟むと 3 行に折り返す）
          className='flex-1 px-2 text-xs font-medium whitespace-nowrap tabular-nums text-muted-foreground max-lg:order-last max-lg:basis-full'
        >
          {pickCount > 0
            ? `新規登録へ回す ${pickCount.toLocaleString()} 件を選択中`
            : `取り込みの対象 ${targetCount.toLocaleString()} 件`}
        </p>
        {narrow && actions.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type='button' variant='outline' disabled={busy} className='h-10'>
                まとめて操作
                <ChevronDown size={16} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              {actions.map(({ label, onSelect }) => (
                <DropdownMenuItem key={label} onSelect={onSelect}>
                  {label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {!narrow && actions.length > 0 && (
          // 入り切らないときは、1 つだけ落とさず、まとめて次の行へ送る
          <div className='flex flex-wrap gap-2'>
            {actions.map(({ label, onSelect }) => (
              <Button
                key={label}
                type='button'
                variant='outline'
                size='sm'
                disabled={busy}
                onClick={onSelect}
              >
                {label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

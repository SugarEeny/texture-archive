import type { ComponentProps, ReactNode } from 'react';
import { SquareCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { InboxSearchInput } from '../InboxSearchInput';

interface Props {
  search: ComponentProps<typeof InboxSearchInput>;
  showConfirmed: boolean;
  onShowConfirmedChange: (next: boolean) => void;
  /** 対応の無い（未確定の）パブリッシャーの数 */
  unmatchedCount: number;
  /** 選択モードの入口。`inline` = SP（検索欄の隣）/ そうでなければ PC（見出し行の右端） */
  selectEntry?: { onEnter: () => void; inline: boolean };
  /** 選択バー。あれば見出し行（見出し・検索・確定済みも表示）と差し替わる */
  selectBar?: ReactNode;
}

function SelectButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type='button' variant='outline' size='sm' className='shrink-0' onClick={onClick}>
      <SquareCheck size={14} />
      選択
    </Button>
  );
}

/**
 * パブリッシャーの取り込みの見出し部。[見出し(PC は title-lg / SP は sr-only)] [検索 (PC は幅 260px)]
 * [確定済みも表示]。その下に未確定の件数と説明。SP の検索は狭い行へ折り返す（/inbox/creators と同じ）。
 */
export function PublishersHeaderBar({
  search,
  showConfirmed,
  onShowConfirmedChange,
  unmatchedCount,
  selectEntry,
  selectBar
}: Props) {
  return (
    <div className='flex flex-col gap-3'>
      {selectBar ? (
        selectBar
      ) : (
        <div className='@container flex flex-wrap items-center gap-x-2 gap-y-3 lg:gap-x-4'>
          <h1 className='text-xl font-bold tracking-[-0.01em] max-lg:sr-only'>パブリッシャー</h1>
          {/* SP で「選択」が並ぶときは 1 行を占め、スイッチを次の行へ送る（検索の文言を切らない） */}
          <div
            className={cn(
              'flex min-w-0 flex-1 lg:max-w-65 lg:flex-none lg:basis-65',
              selectEntry?.inline && 'max-lg:basis-full'
            )}
          >
            <InboxSearchInput {...search} className='flex-1' />
            {selectEntry?.inline && (
              <div className='ml-2 flex'>
                <SelectButton onClick={selectEntry.onEnter} />
              </div>
            )}
          </div>
          <label className='flex items-center gap-2 text-sm text-muted-foreground'>
            <Switch
              checked={showConfirmed}
              onCheckedChange={onShowConfirmedChange}
              aria-label='確定済みも表示'
            />
            <span aria-hidden>確定済みも表示</span>
          </label>
          {selectEntry && !selectEntry.inline && (
            <div className='ml-auto flex'>
              <SelectButton onClick={selectEntry.onEnter} />
            </div>
          )}
        </div>
      )}
      <div className='flex flex-col gap-0.5'>
        <p className='text-sm font-semibold'>対応の無いパブリッシャー {unmatchedCount} 件</p>
        <p className='text-xs text-muted-foreground'>
          届いたプロフィールのうち、サイト上のID とパブリッシャーの対応がまだ無いもの
        </p>
      </div>
    </div>
  );
}

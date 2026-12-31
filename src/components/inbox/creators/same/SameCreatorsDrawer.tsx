import { ArrowLeft, X } from 'lucide-react';
import { Virtuoso } from 'react-virtuoso';
import { Button } from '@/components/ui/button';
import { DialogTitle } from '@/components/ui/dialog';
import { UnifiedModal } from '@/components/UnifiedModal';
import type { useSameCreators } from '@/hooks/inbox/creators/useSameCreators';
import { cn } from '@/lib/utils';
import type { SameCreatorGroupDto } from '@/services/api/inboxSameCreatorsApi';
import { SameCreatorGroupCard } from './SameCreatorGroupCard';
import { SeparatedPairRow } from './SeparatedPairRow';

type View = 'groups' | 'separated';

interface Props {
  /** null = 閉じている */
  view: View | null;
  onViewChange: (view: View | null) => void;
  same: ReturnType<typeof useSameCreators>;
  onMerge: (group: SameCreatorGroupDto) => void;
}

// PC(lg 以上) = 右に 16px 離した 480px の板 / SP = 上を 64px 残すボトムシート。
// UnifiedModal のビューポートは中央寄せなので、Content 自体を fixed にして抜ける
const PANEL_CLASS = cn(
  'fixed flex flex-col overflow-hidden',
  'lg:inset-y-4 lg:right-4 lg:left-auto lg:w-120',
  'max-lg:inset-x-0 max-lg:top-16 max-lg:bottom-0 max-lg:rounded-b-none max-lg:border-x-0 max-lg:border-b-0 max-lg:pb-[env(safe-area-inset-bottom)]'
);

// カードの間は 12px、一覧の上下は 16px（仮想化した行は前後を知らないので、一覧の側で足す）
const CARD_LIST_EDGES = {
  Header: () => <div className='h-1' />,
  Footer: () => <div className='h-4' />
};

/** 同じ人かもしれない組を 1 組ずつ決めるドロワー。「別の人」にした組の一覧にも切り替わる */
export function SameCreatorsDrawer({ view, onViewChange, same, onMerge }: Props) {
  const { groups, separated, busy, error, setSeparate } = same;
  const isSeparated = view === 'separated';
  const count = isSeparated ? separated.length : groups.length;

  return (
    <UnifiedModal
      open={view !== null}
      onOpenChange={(open) => {
        if (!open) onViewChange(null);
      }}
      animation='fade'
      className={PANEL_CLASS}
    >
      <div className='flex shrink-0 items-center gap-3 border-b border-border px-4 py-3'>
        {isSeparated && (
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label='同じ人かもしれない組へ戻る'
            onClick={() => onViewChange('groups')}
          >
            <ArrowLeft className='size-5' />
          </Button>
        )}
        <div className='min-w-0 flex-1'>
          <DialogTitle className='text-base leading-6'>
            {isSeparated ? '「別の人」にした組' : '同じ人かもしれない組'} {count.toLocaleString()}{' '}
            組
          </DialogTitle>
          <p className='text-xs font-medium text-muted-foreground'>
            {isSeparated
              ? '戻すと、もう一度案内に出します'
              : '「別の人」にした組は、今後出しません'}
          </p>
        </div>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label='閉じる'
          onClick={() => onViewChange(null)}
        >
          <X className='size-5' />
        </Button>
      </div>
      {error !== null && (
        <p role='alert' className='shrink-0 px-4 pt-3 text-xs text-destructive'>
          {error}
        </p>
      )}
      <div className='min-h-0 flex-1'>
        {count === 0 ? (
          <p className='px-4 py-16 text-center text-sm text-muted-foreground'>
            {isSeparated ? '「別の人」にした組はありません' : '残っている組はありません'}
          </p>
        ) : isSeparated ? (
          <Virtuoso
            key='separated'
            data={separated}
            style={{ height: '100%' }}
            computeItemKey={(_, [a, b]) => `${a.id}-${b.id}`}
            itemContent={(_, pair) => (
              <SeparatedPairRow
                pair={pair}
                busy={busy}
                onRestore={() => setSeparate([pair[0].id, pair[1].id], false)}
              />
            )}
          />
        ) : (
          <Virtuoso
            key='groups'
            components={CARD_LIST_EDGES}
            data={groups}
            style={{ height: '100%' }}
            computeItemKey={(_, { creators }) => creators.map(({ id }) => id).join('-')}
            itemContent={(_, group) => (
              <SameCreatorGroupCard
                group={group}
                busy={busy}
                onSeparate={() =>
                  setSeparate(
                    group.creators.map(({ id }) => id),
                    true
                  )
                }
                onMerge={() => onMerge(group)}
              />
            )}
          />
        )}
      </div>
      {!isSeparated && separated.length > 0 && (
        <div className='shrink-0 border-t border-border px-4 py-2'>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            onClick={() => onViewChange('separated')}
            className='text-xs text-muted-foreground max-lg:h-10'
          >
            「別の人」にした組 {separated.length.toLocaleString()}
          </Button>
        </div>
      )}
    </UnifiedModal>
  );
}

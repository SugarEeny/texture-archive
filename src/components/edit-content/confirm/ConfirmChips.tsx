import { Minus, Plus } from 'lucide-react';
import { Tag } from '../../common/Tag';
import { PeopleAvatar } from '../../people/PeopleAvatar';
import { cn } from '../../../lib/utils';
import type { DiffCreatorRef } from '../../../hooks/useContentDiff';
import { resolveConfirmEntityVisual, type ConfirmEntitySources } from './confirmEntityVisual';

type Change = 'add' | 'del';

const SIGN = {
  add: { Icon: Plus, label: '追加' },
  del: { Icon: Minus, label: '削除' }
} as const;

/** ＋/− の記号。スクリーンリーダーには「追加」「削除」と読ませる */
function Sign({ change }: { change: Change }) {
  const { Icon, label } = SIGN[change];
  return (
    <>
      <Icon className='size-3.5 shrink-0' strokeWidth={3} aria-hidden />
      <span className='sr-only'>{label}</span>
    </>
  );
}

const TAG_CLASS: Record<Change, string> = {
  add: 'gap-1 bg-success-soft text-success',
  del: 'gap-1 text-muted-foreground'
};

export function ConfirmTagChip({ name, change }: { name: string; change: Change }) {
  return (
    <Tag className={TAG_CLASS[change]}>
      <Sign change={change} />
      <span className={cn(change === 'del' && 'line-through')}>{name}</span>
    </Tag>
  );
}

interface CreatorProps {
  creator: DiffCreatorRef;
  change: Change;
  sources: ConfirmEntitySources;
}

export function ConfirmCreatorChip({ creator, change, sources }: CreatorProps) {
  const ref = { kind: 'creators' as const, id: creator.id, name: creator.name };
  const { imageUrl } = resolveConfirmEntityVisual(ref, sources);
  return (
    <Tag className={cn('h-6 gap-1 pr-2.5 pl-2', TAG_CLASS[change])}>
      <Sign change={change} />
      <PeopleAvatar
        kind='creator'
        id={creator.id ?? 0}
        name={creator.name}
        imageUrl={imageUrl}
        className={cn(
          'size-5 rounded-full border border-border bg-card text-[11px] leading-none text-foreground',
          change === 'del' && 'opacity-60'
        )}
      />
      <span className={cn(change === 'del' && 'line-through')}>{creator.name}</span>
    </Tag>
  );
}

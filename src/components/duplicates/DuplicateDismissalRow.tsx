import { Button } from '@/components/ui/button';
import { DuplicateSideBySide } from './DuplicateSideBySide';
import type { DuplicateDismissal } from '@/types/duplicates';

interface Props {
  dismissal: DuplicateDismissal;
  busy: boolean;
  onUndismiss: (dismissal: DuplicateDismissal) => void;
}

/** 却下済みのペア。解除すると次回のスキャンから候補に戻る */
export function DuplicateDismissalRow({ dismissal, busy, onUndismiss }: Props) {
  const { a, b } = dismissal;
  return (
    <li className='rounded-xl border border-border bg-card p-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex items-baseline gap-2'>
          <span className='text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'>
            却下
          </span>
          <span className='text-xs text-muted-foreground'>
            {new Date(dismissal.dismissedAt).toLocaleString('ja-JP', {
              dateStyle: 'short',
              timeStyle: 'short'
            })}
          </span>
        </div>
        <Button
          variant='outline'
          size='sm'
          disabled={busy}
          aria-label={`${a.title} と ${b.title} の却下を解除`}
          onClick={() => onUndismiss(dismissal)}
        >
          却下の解除
        </Button>
      </div>

      <DuplicateSideBySide a={a} b={b} size='sm' />
    </li>
  );
}

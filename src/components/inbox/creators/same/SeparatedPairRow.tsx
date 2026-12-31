import { Button } from '@/components/ui/button';
import type { SeparatePairDto } from '@/services/api/inboxSameCreatorsApi';

interface Props {
  pair: SeparatePairDto;
  busy: boolean;
  onRestore: () => void;
}

/** 「別の人」と決めた 2 人。同名の人もいるので、区別用テキストがあれば添える */
export function SeparatedPairRow({ pair, busy, onRestore }: Props) {
  const [a, b] = pair;
  return (
    <div className='flex min-h-15 items-center gap-3 border-b border-border px-4 py-2'>
      <div className='min-w-0 flex-1 text-sm font-medium wrap-anywhere'>
        {pair.map(({ id, name, distinguishingText }) => (
          <p key={id}>
            {name}
            {distinguishingText && (
              <span className='ml-2 text-xs text-muted-foreground'>{distinguishingText}</span>
            )}
          </p>
        ))}
      </div>
      <Button
        type='button'
        variant='outline'
        size='sm'
        disabled={busy}
        onClick={onRestore}
        aria-label={`${a.name} と ${b.name} を案内に戻す`}
        className='shrink-0 text-xs max-lg:h-10'
      >
        戻す
      </Button>
    </div>
  );
}

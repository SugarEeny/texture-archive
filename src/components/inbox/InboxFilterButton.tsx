import { useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface Props {
  /** 効いている条件の数。0 ならバッジなし */
  count: number;
  /** 開閉 state はこのボタンが持ち、ドロワーは呼び出し側が描く */
  renderDrawer: (open: boolean, onOpenChange: (open: boolean) => void) => ReactNode;
  className?: string;
}

/** 取り込み系一覧の「絞り込み」ボタン（条件の数バッジ付き）。押すと renderDrawer のドロワーを開く */
export function InboxFilterButton({ count, renderDrawer, className }: Props) {
  const [open, setOpen] = useState(false);
  const active = count > 0;

  return (
    <>
      <Button
        type='button'
        variant='outline'
        size='sm'
        aria-label={active ? `絞り込み（${count}件適用中）` : '絞り込み'}
        aria-expanded={open}
        aria-haspopup='dialog'
        onClick={() => setOpen(true)}
        className={cn(
          'h-9 shrink-0 gap-1.5 text-sm',
          active ? 'border-transparent bg-primary-soft text-primary' : 'border-border bg-card',
          className
        )}
      >
        <SlidersHorizontal size={14} />
        <span className='@max-[20rem]:hidden'>絞り込み</span>
        {active && (
          <span className='inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-card px-1.5 text-[11px] font-medium tabular-nums'>
            {count}
          </span>
        )}
      </Button>
      {renderDrawer(open, setOpen)}
    </>
  );
}

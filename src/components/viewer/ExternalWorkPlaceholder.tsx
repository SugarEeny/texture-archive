import { ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';

/** 未所持の相手の絵の代わり（破線の枠と外部リンクの印）。大きさは呼び出し側が決める */
export function ExternalWorkPlaceholder({ className }: { className?: string }) {
  return (
    <span
      data-testid='external-work-placeholder'
      className={cn(
        'flex aspect-square shrink-0 items-center justify-center rounded-lg border border-dashed border-border-strong text-muted-foreground',
        className
      )}
    >
      <ExternalLink className='size-4' aria-hidden />
    </span>
  );
}

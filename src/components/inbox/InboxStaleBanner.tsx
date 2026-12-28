import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  useInboxListStaleness,
  type InboxListCount
} from '../../hooks/inbox/useInboxListStaleness';

interface Props {
  /** 一覧をその場で取り直す。reject したら帯を戻す */
  onRefresh: () => Promise<void> | void;
  /** 変わると帯を消す（絞り込みの変更など） */
  resetKey?: string;
  /** 渡した一覧だけ「新しく N 件」を出す（決済・プランは渡さず常に汎用の文言） */
  count?: InboxListCount;
  className?: string;
}

/**
 * 他人の変更で一覧が古くなったかもしれないときだけ出る 1 行の帯（承認済みデザイン案 A）。
 * 勝手に一覧を差し替えない代わりに「更新」で取り直させる。合図・probe による再描画を
 * この帯の中に閉じ込めるため、フックはここで呼ぶ
 */
export function InboxStaleBanner({ onRefresh, resetKey, count, className }: Props) {
  const { parts, markFresh, restore } = useInboxListStaleness(resetKey, count);
  if (!parts) return null;

  const handleRefresh = async () => {
    markFresh();
    try {
      await onRefresh();
    } catch {
      restore();
    }
  };

  return (
    <div
      role='status'
      aria-live='polite'
      className={cn(
        'flex h-11 items-center gap-3 rounded-xl border border-border bg-card pl-3 pr-2 text-xs font-semibold text-foreground lg:h-9',
        className
      )}
    >
      <span className='min-w-0 flex-1 truncate'>
        {parts.before}
        {parts.count !== null && <span className='font-extrabold'>{parts.count}</span>}
        {parts.after}
      </span>
      <Button
        type='button'
        variant='ghost'
        onClick={handleRefresh}
        className='h-7 shrink-0 gap-1 rounded-lg px-2 text-xs font-bold text-primary hover:text-primary'
      >
        <RefreshCw aria-hidden className='size-3.5' />
        更新
      </Button>
    </div>
  );
}

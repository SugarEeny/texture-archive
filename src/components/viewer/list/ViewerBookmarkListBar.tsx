import type { ReactNode } from 'react';
import { LocateFixed } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  count: number;
  /** 並びの呼び名（ページ順 / 時刻順） */
  orderLabel: string;
  /** 現在地に当たる行があるときだけ渡す。無ければボタンを出さない */
  onJumpCurrent?: () => void;
  /** 左側の差し替え（音声の絞り込み）。省略時は「N 件 · 並び」 */
  leading?: ReactNode;
}

/** 一覧上部の帯（面なし・border-b のみ・高さ 42px 固定で「現在地へ」の出入りで行がずれない）。左に「N 件 · 並び」、右に「現在地へ」。 */
export function ViewerBookmarkListBar({ count, orderLabel, onJumpCurrent, leading }: Props) {
  return (
    <div className='flex h-10.5 shrink-0 items-center gap-2 border-b border-border px-4 text-xs text-muted-foreground'>
      {leading ?? (
        <span>
          {count} 件 · {orderLabel}
        </span>
      )}
      {onJumpCurrent && (
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='ml-auto h-7.5 text-xs text-muted-foreground'
          onClick={onJumpCurrent}
        >
          <LocateFixed />
          現在地へ
        </Button>
      )}
    </div>
  );
}

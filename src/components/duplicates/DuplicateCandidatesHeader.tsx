import { useState } from 'react';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DuplicateScanStatsDetails } from './DuplicateScanStatsDetails';
import type { DuplicateScanStats } from '@/types/duplicates';

interface Props {
  stats: DuplicateScanStats | null;
  /** 画面に並んでいるペア数。`stats.candidatePairs`（精査前の分母）とは別物なので並べて出す */
  shownPairs: number;
  isLoading: boolean;
  onRescan: () => void;
}

/**
 * 候補一覧の見出し行。件数・走査/却下の内訳・「内訳」の開閉・再スキャンを持つ。
 *
 * 「走査」= `scannedWorks`、「却下」= `dismissedPairs`（スキャン中に候補から落とした数）。
 * タブの「却下済み」バッジは `dismissals.length`（却下操作の記録一覧）で母集団が別
 * — スキャンのたびに変わりうる `dismissedPairs` と、蓄積された却下記録の件数は一致しない。
 */
export function DuplicateCandidatesHeader({ stats, shownPairs, isLoading, onRescan }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <div
        data-testid='duplicate-scan-stats'
        className='flex flex-wrap items-center justify-between gap-3'
      >
        <div className='flex flex-wrap items-baseline gap-2'>
          <span className='text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'>
            候補
          </span>
          <span className='text-xl font-bold tracking-[-0.01em] tabular-nums'>{shownPairs}</span>
          <span className='text-xs text-muted-foreground'>
            {stats === null ? (
              isLoading ? (
                'スキャン中…'
              ) : (
                'スキャン結果なし'
              )
            ) : (
              <>
                スキャン {stats.scannedWorks} ・ 却下 {stats.dismissedPairs}
              </>
            )}
          </span>
        </div>
        <div className='flex items-center gap-1'>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            disabled={stats === null}
            aria-expanded={open}
            aria-controls='duplicate-scan-details'
            onClick={() => setOpen((v) => !v)}
          >
            内訳
            <ChevronDown size={14} aria-hidden />
          </Button>
          <Button variant='outline' size='sm' disabled={isLoading} onClick={onRescan}>
            <RefreshCw size={16} aria-hidden />
            再スキャン
          </Button>
        </div>
      </div>

      {stats !== null && (stats.truncated || stats.droppedBuckets > 0) && (
        <p role='alert' className='mt-2 text-xs text-destructive'>
          {stats.truncated && '上限に達したため候補の追加を打ち切り。表示は全体の一部。'}
          {stats.droppedBuckets > 0 &&
            `大きすぎるバケット ${stats.droppedBuckets} 件（作品参照 ${stats.droppedRows} 件）を丸ごと破棄。その分の重複は候補に未掲載。`}
        </p>
      )}

      {open && stats !== null && (
        <div id='duplicate-scan-details' className='mt-2'>
          <DuplicateScanStatsDetails stats={stats} />
        </div>
      )}
    </div>
  );
}

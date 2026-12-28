/**
 * 責務: 引っ張って更新の段階表示（アイコン + 文言）。本文が下へずれてできた隙間に見せる。
 * 利用元: AppLayout（ずらす中身の直前に置く）
 * 依存: utils/pullToRefresh（PullPhase）
 * 注意: 高さ 0 の relative の中に bottom-0 の帯を置く。中身が下へずれると帯が見える。
 */
import { ArrowDown, ArrowUp, Info } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import type { PullPhase } from '../utils/pullToRefresh';

interface PullToRefreshIndicatorProps {
  phase: PullPhase;
  blockedMessage?: string | null;
}

function PhaseContent({
  phase,
  blockedMessage
}: {
  phase: Exclude<PullPhase, 'idle'>;
  blockedMessage?: string | null;
}) {
  if (phase === 'blocked') {
    return (
      <>
        <Info size={16} className='shrink-0' />
        <span className='whitespace-nowrap'>{blockedMessage}</span>
      </>
    );
  }
  if (phase === 'refreshing') {
    return (
      <>
        <BrandSpinner size={16} className='text-primary' />
        <span className='text-foreground'>更新中…</span>
      </>
    );
  }
  if (phase === 'armed') {
    return (
      <>
        <ArrowUp size={16} />
        <span>離すと更新</span>
      </>
    );
  }
  return (
    <>
      <ArrowDown size={16} />
      <span>引っ張って更新</span>
    </>
  );
}

export function PullToRefreshIndicator({ phase, blockedMessage }: PullToRefreshIndicatorProps) {
  if (phase === 'idle') return null;
  const tone = phase === 'armed' ? 'text-foreground' : 'text-muted-foreground';
  return (
    <div className='relative h-0' aria-live='polite'>
      <div
        className={`absolute bottom-0 inset-x-0 flex h-14 items-center justify-center gap-1.5 px-4 text-xs ${tone}`}
      >
        <PhaseContent phase={phase} blockedMessage={blockedMessage} />
      </div>
    </div>
  );
}

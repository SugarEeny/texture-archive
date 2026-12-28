import { ArrowLeftRight, ArrowUpDown } from 'lucide-react';
import { DuplicateBriefSummary } from './DuplicateBriefSummary';
import type { DuplicateContentBrief } from '@/types/duplicates';

interface Props {
  a: DuplicateContentBrief;
  b: DuplicateContentBrief;
  /** `DuplicateBriefSummary` へそのまま渡す。既定 'lg'（候補行）、却下済み行は 'sm' */
  size?: 'lg' | 'sm';
}

/**
 * 候補行・却下済み行が共用する「2 列 + 中央の矢印」の本文。
 * SP（縦積み）では矢印を横向き→縦向きへ差し替える（`ArrowLeftRight` → `ArrowUpDown`）。
 */
export function DuplicateSideBySide({ a, b, size }: Props) {
  return (
    <div className='mt-3 flex flex-col gap-4 sm:flex-row sm:items-center'>
      <div className='min-w-0 flex-1'>
        <DuplicateBriefSummary brief={a} size={size} />
      </div>
      <ArrowLeftRight
        size={16}
        className='hidden shrink-0 text-muted-foreground sm:block'
        aria-hidden
      />
      <ArrowUpDown
        size={16}
        className='shrink-0 self-center text-muted-foreground sm:hidden'
        aria-hidden
      />
      <div className='min-w-0 flex-1'>
        <DuplicateBriefSummary brief={b} size={size} />
      </div>
    </div>
  );
}

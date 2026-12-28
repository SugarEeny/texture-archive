import { Check } from 'lucide-react';
import { Tag } from '@/components/common/Tag';
import { formatMatchSummary } from '@/utils/duplicatePlan';
import { taskProgressPercent } from '@/utils/backgroundTaskLabel';
import type { DuplicatePair } from '@/types/duplicates';

interface Props {
  pair: DuplicatePair;
}

/**
 * 候補ペアの一致の根拠を出す帯。**面も枠も敷かない**
 * （design_system §6.3 — 帯に面を敷くと中の項目のホバーがどちらかのテーマで消える）。
 *
 * `compared === 0`（精査不能）はバーを出さない。分母の無い割合には意味が無いので、
 * `formatMatchSummary` がそのまま理由（`pair.reason`）を返す。
 */
export function DuplicateMatchBand({ pair }: Props) {
  const percent = taskProgressPercent(pair.matched, pair.compared) ?? 0;

  return (
    <div className='flex flex-wrap items-center justify-between gap-3'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='text-sm font-semibold'>{formatMatchSummary(pair)}</span>
        {pair.verified ? (
          <span className='inline-flex items-center gap-1 text-xs text-success'>
            <Check size={14} aria-hidden />
            精査済み
          </span>
        ) : (
          <Tag>未検証</Tag>
        )}
      </div>
      {pair.compared > 0 && (
        <div
          className='h-1 w-40 max-sm:w-full overflow-hidden rounded-full bg-muted'
          role='meter'
          aria-valuemin={0}
          aria-valuemax={pair.compared}
          aria-valuenow={pair.matched}
          aria-label='一致した代表点の割合'
        >
          <div
            className='h-full rounded-full bg-primary'
            style={{ width: `${percent}%` }}
            data-testid='duplicate-match-bar'
          />
        </div>
      )}
    </div>
  );
}

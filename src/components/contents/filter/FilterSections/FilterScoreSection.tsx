import { cn } from '@/lib/utils';
import { isScoreInRange } from '@/utils/contentsFilter/scoreRange';
import type { FilterState } from '../../../../types/ui';

const SCORE_VALUES = [0, 1, 2, 3, 4, 5] as const;

/** 範囲の見た目: 両端 = 塗り / 間 = primary-soft / 範囲外 = muted（ホバーは「押すと選ばれる」§6.1） */
function segmentClass(v: number, min: number | null, max: number | null, inRange: boolean) {
  if (!inRange) return 'bg-muted text-foreground hover:bg-primary/10 hover:text-primary';
  const isEnd = v === (min ?? 0) || v === (max ?? 5);
  return isEnd
    ? 'bg-primary font-bold text-primary-foreground'
    : 'bg-primary-soft font-semibold text-primary';
}

/** スコアの範囲を 0〜5 の 6 等分セグメントで選ぶ。未設定の切り替えは見出し行側（RatingGroup）に置く */
export function FilterScoreSection({
  draft,
  onSelect
}: {
  draft: FilterState;
  onSelect: (v: number) => void;
}) {
  const range = { min: draft.scoreMin, max: draft.scoreMax };
  return (
    <section>
      <div role='group' aria-label='スコアの範囲' className='flex gap-0.5'>
        {SCORE_VALUES.map((v) => {
          const inRange = isScoreInRange(range, v);
          return (
            <button
              key={v}
              type='button'
              aria-label={`スコア ${v}`}
              aria-pressed={inRange}
              onClick={() => onSelect(v)}
              className={cn(
                'grid h-8 flex-1 place-items-center text-xs font-medium transition-colors first:rounded-l-lg last:rounded-r-lg',
                segmentClass(v, range.min, range.max, inRange)
              )}
            >
              {v}
            </button>
          );
        })}
      </div>
    </section>
  );
}

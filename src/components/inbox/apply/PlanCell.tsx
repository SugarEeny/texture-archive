import { cn } from '@/lib/utils';
import { formatReleaseDateTime } from '../../../utils/releaseDateTime';
import { CHANGE_LABELS } from './planChangeLabels';
import type { PlanChange } from '../../../services/api/inboxApplyApi';

/** 日付の変更に日時が添えられていたら、端末の TZ で「YYYY/MM/DD HH:mm」にする（サーバーは時刻を文字列にしない） */
function valuesOf(change: PlanChange): { value: string; before: string | undefined } {
  if (change.key !== 'releaseDate') return { value: change.value, before: change.before };
  const value = formatReleaseDateTime(change.value, change.releasedAt) ?? change.value;
  const before =
    change.before !== undefined
      ? (formatReleaseDateTime(change.before, change.beforeReleasedAt) ?? change.before)
      : undefined;
  return { value, before };
}

interface Props {
  change: PlanChange;
}

/**
 * 変更点1つの箱。`replaces`（既にある値を置き換える）なら警告の枠を付ける
 * （design_system 1.4「警告は枠に置く」）。`before` があるものだけ取り消し線付きの
 * 「旧値 → 新値」で見せる。タグ・クレジットのような件数（`+3` 等）は `before` を
 * 持たないので、そのまま `value` だけを出す。
 */
export function PlanCell({ change }: Props) {
  const { value, before } = valuesOf(change);
  const showBefore = change.replaces && before !== undefined;

  return (
    <span
      className={cn(
        'inline-flex max-w-full flex-col rounded-lg bg-muted px-2 py-1',
        change.replaces && 'border border-warning bg-warning-soft'
      )}
    >
      <span className='text-[11px] font-medium text-muted-foreground'>
        {CHANGE_LABELS[change.key]}
      </span>
      <span className='truncate text-xs font-medium'>
        {showBefore ? (
          <>
            <span className='text-muted-foreground line-through'>{before}</span> →{' '}
            {value}
          </>
        ) : (
          value
        )}
      </span>
    </span>
  );
}

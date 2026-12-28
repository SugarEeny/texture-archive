import type { ContentDetail } from '../../types/ui';
import { formatDetailProgressLabel } from '../../utils/progressLabel';
import { cn } from '../../lib/utils';

/**
 * 左レールの進捗（リファレンス DetailB）。
 *
 * **右肩は「45% 完了」ではなく「79 / 128 ページ」。** 割合だけだと、あと何ページで
 * 終わるのかが分からない。単位は種別で変わるので `formatDetailProgressLabel` が決める。
 *
 * トラックは半透明の黒/白ではなく面トークン。半透明だと下地（card / background）ごとに
 * 濃さが変わる。進行中 = アクセント / 完了 = foreground（§1.3）。
 */
export function DetailRailProgress({ content }: { content: ContentDetail }) {
  if (content.progressPercent == null) return null;
  const label = formatDetailProgressLabel(content);

  return (
    <div data-testid='progress-bar' className='space-y-1.5'>
      <div className='flex items-baseline justify-between gap-2'>
        <span className='text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'>
          進捗
        </span>
        {label && (
          <span className='truncate text-[11px] font-medium text-muted-foreground tabular-nums'>
            {label}
          </span>
        )}
      </div>
      <div className='h-1.5 w-full overflow-hidden rounded-full bg-muted'>
        <div
          className={cn(
            'h-full rounded-full',
            content.isCompleted ? 'bg-foreground' : 'bg-primary'
          )}
          style={{ width: `${content.progressPercent}%` }}
        />
      </div>
    </div>
  );
}

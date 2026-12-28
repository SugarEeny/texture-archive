/**
 * シークバー上に A-B 区間を重ねるオーバーレイ。`ViewerSeekBar` の children として重ねる。
 * armed = 縦線1本 + 「A 0:42.3」ラベル / looping = 帯 + 両端リップ（**ラベルは出さない**）。
 *
 * ループ中にラベルを出さないのは、同じ時刻がループ行（ViewerLoopRow）に既に出ていて
 * 二重になるうえ、区間が短いと A と B のラベルが互いに重なって読めなくなるため
 * （実機で確認して決めた。承認済みデザイン案からの変更点）。armed のときはループ行が
 * まだ無いので、そこだけラベルで位置を伝える。
 */
import { cn } from '@/lib/utils';
import { formatLoopTime, type LoopRange } from '../../utils/loopRange';

interface Props {
  range: LoopRange;
  duration: number;
  tone?: 'floating' | 'surface';
}

function percent(seconds: number, duration: number): number {
  return Math.max(0, Math.min(100, (seconds / duration) * 100));
}

function leftPercent(seconds: number, duration: number): string {
  return `${percent(seconds, duration)}%`;
}

const LABEL_CLASS = 'absolute top-0 whitespace-nowrap text-xs font-medium tabular-nums';

/**
 * A 待ちラベルの transform。
 * - 横: 位置と同じ割合だけ左へずらす（左端 = 左揃え・中央 = 中央揃え・右端 = 右揃え）。中央揃え固定だと端で
 *   バーの外の時刻表示へはみ出す
 * - 縦: 下端を中心線から 10px 上げる（つまみ直径 16px の半分 + 2px）。中心線に付けるとつまみの上半分に重なる
 */
function labelTransform(p: number): string {
  return `translateX(-${p}%) translateY(calc(-100% - 10px))`;
}

/** シークバー上の A-B 区間オーバーレイ */
export function ViewerLoopSeekOverlay({ range, duration, tone = 'floating' }: Props) {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  if (range.phase === 'off') return null;
  if (range.a == null) return null;

  if (range.phase === 'armed') {
    const p = percent(range.a, duration);
    const left = `${p}%`;
    return (
      <div className='pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2'>
        <span
          className='absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-warning'
          style={{ left }}
        />
        <span
          className={cn(LABEL_CLASS, 'text-warning')}
          style={{ left, transform: labelTransform(p) }}
        >
          A {formatLoopTime(range.a)}
        </span>
      </div>
    );
  }

  if (range.b == null) return null;
  const leftA = leftPercent(range.a, duration);
  const leftB = leftPercent(range.b, duration);
  const width = `${Math.max(0, Math.min(100, ((range.b - range.a) / duration) * 100))}%`;
  const ripClass = cn(
    'absolute top-1/2 h-4 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-sm',
    tone === 'surface' ? 'bg-background' : 'bg-neutral-100 dark:bg-neutral-800'
  );

  return (
    <div className='pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2'>
      <span
        className='absolute top-1/2 h-3 -translate-y-1/2 rounded-sm bg-primary'
        style={{ left: leftA, width }}
      />
      <span className={ripClass} style={{ left: leftA }} />
      <span className={ripClass} style={{ left: leftB }} />
    </div>
  );
}

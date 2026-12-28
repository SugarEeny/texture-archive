/**
 * 区間の端のコマ 1 枚分（サムネ + 情報）。A は「情報 | サムネ」（mirror）、B は「サムネ | 情報」。
 * サムネは 16:9 の枠に object-contain。読み込み中は前の画像を薄く出す。
 */
import { cn } from '@/lib/utils';
import { formatPreciseTime } from '@/utils/loopDraft';

interface Props {
  edge: 'a' | 'b';
  /** 端の時刻（秒） */
  seconds: number;
  /** A = そのコマ番号 / B = 直前コマの番号 */
  frameNumber: number;
  fps: number;
  url: string | null;
  loading: boolean;
  /** 行（PC）= サムネと情報を横に並べる / 列（SP）= サムネ上・情報下 */
  layout: 'row' | 'column';
  /** row のとき「情報 | サムネ」にして情報を右揃えにする（A 側） */
  mirror?: boolean;
  onNudge: (dir: -1 | 1) => void;
}

/** 整数ならそのまま、そうでなければ小数 2 桁 */
function formatFps(fps: number): string {
  return Number.isInteger(fps) ? String(fps) : fps.toFixed(2);
}

const NUDGE =
  'rounded-lg border border-border-strong px-2 py-1 text-xs text-foreground transition-colors hover:bg-accent';

export function LoopEdgeFrameCard({
  edge,
  seconds,
  frameNumber,
  fps,
  url,
  loading,
  layout,
  mirror = false,
  onNudge
}: Props) {
  const name = edge === 'a' ? 'A' : 'B';
  const badge = edge === 'a' ? 'A' : 'B の直前';
  const frameText = `${edge === 'b' ? '直前コマ ' : ''}#${frameNumber} @${formatFps(fps)}fps`;
  const row = layout === 'row';
  const alignRight = row && mirror;

  const thumb = (
    <div
      className={cn(
        'relative aspect-video overflow-hidden rounded-lg bg-muted',
        row ? 'w-56 shrink-0' : 'w-full'
      )}
    >
      {url && (
        <img
          src={url}
          alt={`${name} のコマ`}
          className={cn('size-full object-contain transition-opacity', loading && 'opacity-50')}
        />
      )}
      <span className='absolute top-1 left-1 rounded-sm bg-primary-soft px-1.5 text-xs text-primary'>
        {badge}
      </span>
    </div>
  );

  const info = (
    <div
      className={cn(
        'flex min-w-0 flex-1 flex-col gap-1',
        alignRight ? 'items-end text-right' : 'items-start text-left',
        !row && 'items-center text-center'
      )}
    >
      <span className='text-[11px] font-bold tracking-[0.08em] text-primary'>{name} 端</span>
      <span className='text-sm font-medium tabular-nums'>{formatPreciseTime(seconds)}</span>
      <span className='text-xs text-muted-foreground tabular-nums'>{frameText}</span>
      <div className='flex gap-1'>
        <button
          type='button'
          aria-label={`${name} を 1 コマ戻す`}
          className={NUDGE}
          onClick={() => onNudge(-1)}
        >
          −1 コマ
        </button>
        <button
          type='button'
          aria-label={`${name} を 1 コマ進める`}
          className={NUDGE}
          onClick={() => onNudge(1)}
        >
          +1 コマ
        </button>
      </div>
    </div>
  );

  return (
    <div
      data-testid={`loop-frame-card-${edge}`}
      className={cn('flex min-w-0 gap-3', row ? 'items-center' : 'flex-col')}
    >
      {mirror && row ? (
        <>
          {info}
          {thumb}
        </>
      ) : (
        <>
          {thumb}
          {info}
        </>
      )}
    </div>
  );
}

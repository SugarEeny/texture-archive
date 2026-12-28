/**
 * 責務: 作品が 1 件も無いときの絵。ロゴの升目を点線にし、輪を虫めがねに見立てる。
 * 利用元: ContentsEmptyState
 * 依存: --logo-ring（ロゴを描く所だけの色。docs/design_system.md §7.10）
 * 注意: レンズの中は塗らない。奥の升目が透けて見えるのが正。
 *       ロゴの図柄なので TRADEMARKS.md の対象
 */
const CELL_SIZE = 131.75;
const CELL_OFFSETS = [39.93, 190.12, 340.32];

/** public/icons/icon.svg の輪を、縦の潰しと傾きを掛ける前の形に戻したもの（切れ目つき） */
const LENS_PATH =
  'M9.36 -241.82A242 242 0 1 1 -171.85 -170.39L-130.61 -161.43A183.92 183.92 0 1 0 7.11 -215.72Z';

export function EmptyShelfArt() {
  return (
    <svg viewBox='0 0 512 512' className='size-18 overflow-visible' aria-hidden='true'>
      <g
        className='stroke-muted-foreground opacity-50'
        fill='none'
        strokeWidth={15}
        strokeLinecap='round'
        strokeDasharray='0.1 30'
      >
        {CELL_OFFSETS.flatMap((y) =>
          CELL_OFFSETS.map((x) => (
            <rect key={`${x}-${y}`} x={x} y={y} width={CELL_SIZE} height={CELL_SIZE} rx={23.06} />
          ))
        )}
      </g>
      <line
        x1={394}
        y1={394}
        x2={482}
        y2={482}
        stroke='var(--logo-ring)'
        strokeWidth={48}
        strokeLinecap='round'
      />
      <path
        d={LENS_PATH}
        fill='var(--logo-ring)'
        transform='translate(300 300) scale(0.57) rotate(-4.89)'
      />
    </svg>
  );
}

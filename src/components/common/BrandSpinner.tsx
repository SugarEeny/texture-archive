import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * 責務: ロゴ（3x3 の升目 + 傾いた輪）をもとにした読み込み中の表示。輪の太さの分布は画面に固定し、
 *       切れ目だけが軌道を巡る。
 * 利用元: 読み込み中を出すすべての画面（lucide の Loader2 は使わない。docs/design_system.md §7.10）
 * 依存: index.css の .brand-spinner 系（動き・切れ目の mask・動きを減らす設定）
 * 注意: 切れ目の付いた mask を回し、その中身を同じ周期で逆に回して輪を止めて見せている。
 *       片方の速さだけを変えると輪ごと回る。動かすのは span だけ（SVG への transform は
 *       GPU 合成されない。react-performance.md）。大きさは className でなく size で渡す
 *       （大きさで形が変わるため）。
 */
interface BrandSpinnerProps extends Omit<ComponentProps<'span'>, 'children' | 'style'> {
  /** 1 辺の px。48 以上 = 輪と升目 / 24 以上 = ロゴと同じ平たい輪 / それ未満 = 少し起こした輪 */
  size: number;
  /** 読み上げる名前。省略時は飾りとして読み上げから外す（隣に文言や role='status' がある場合） */
  label?: string;
  /** 作品画像の黒い半透明の上に置く。升目を --on-art-fg にする（輪だけの大きさでは文字色を渡す） */
  onArt?: boolean;
  /** 止めて見せる（待っているだけで、まだ進んでいないとき） */
  paused?: boolean;
}

type Variant = 'full' | 'flat' | 'raised';

/** 切れ目の無い輪。ロゴの輪を縦の潰しと傾きを掛ける前の円に戻したもの（外円と、中心を上へずらした内円） */
const RING_PATH: Record<'logo' | 'bold', string> = {
  /** public/icons/icon.svg の太さ */
  logo: 'M0 -242A242 242 0 1 1 0 242A242 242 0 1 1 0 -242ZM0 -215.86A183.92 183.92 0 1 1 0 151.98A183.92 183.92 0 1 1 0 -215.86Z',
  /** public/icons/icon-small.svg の太さ */
  bold: 'M0 -252A252 252 0 1 1 0 252A252 252 0 1 1 0 -252ZM0 -196.3A166.32 166.32 0 1 1 0 136.34A166.32 166.32 0 1 1 0 -196.3Z'
};

const CELL_OFFSETS = [7.8, 37.13, 66.47];

/** 左上から右下へ流れる波。負の遅れにして、出た瞬間から波の途中を見せる */
const CELLS = CELL_OFFSETS.flatMap((top, row) =>
  CELL_OFFSETS.map((left, column) => ({
    key: `${row}-${column}`,
    style: {
      top: `${top}%`,
      left: `${left}%`,
      animationDelay: `${((row + column) * 0.18 - 1.8).toFixed(2)}s`
    }
  }))
);

function variantOf(size: number): Variant {
  if (size >= 48) return 'full';
  return size >= 24 ? 'flat' : 'raised';
}

export function BrandSpinner({
  size,
  label,
  onArt = false,
  paused = false,
  className,
  ...rest
}: BrandSpinnerProps) {
  const variant = variantOf(size);
  return (
    <span
      {...rest}
      data-slot='brand-spinner'
      data-variant={variant}
      data-on-art={onArt || undefined}
      data-paused={paused || undefined}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      className={cn('brand-spinner relative block shrink-0', className)}
      style={{ width: size, height: size }}
    >
      {variant === 'full' &&
        CELLS.map((cell) => (
          <span
            key={cell.key}
            data-slot='brand-spinner-cell'
            className='brand-spinner-cell'
            style={cell.style}
          />
        ))}
      <span className='brand-spinner-tilt'>
        <span className='brand-spinner-gap'>
          <span className='brand-spinner-ring'>
            <svg viewBox='-256 -256 512 512' className='size-full overflow-visible'>
              <path
                fill='currentColor'
                fillRule='evenodd'
                d={RING_PATH[variant === 'full' ? 'logo' : 'bold']}
              />
            </svg>
          </span>
        </span>
      </span>
    </span>
  );
}

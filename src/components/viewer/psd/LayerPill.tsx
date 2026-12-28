/**
 * レイヤーチップの帯（`ViewerLayerStrip`）の1ピル。トグルで反転集合（保存時から表示状態を
 * 切り替えたノード id の集合）を操作する。
 * ON（実効的に表示）: `bg-primary-soft text-primary font-semibold` / OFF: `FLOATING_INSET`。
 * 親（直属の第1階層グループ）が実効的に非表示なら、色はそのまま淡色（`opacity-50`）を重ねる
 * （自分の反転状態は保持したまま「今は見えていない」ことだけを示す）。
 * 調整レイヤー等（`disabled`）は無効表示（`opacity-45`）で押せない。
 * 合成 API がまだ追従していない（`pending`）間はピルの中に 11px のスピナー
 * （ラッパ span を回す — SVG への直接 transform は GPU 合成されないため）
 */
import { cn } from '@/lib/utils';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { FLOATING_INSET } from '../floatingMenuStyles';

interface Props {
  id: number;
  label: string;
  /** 実効的に表示されているか（isEffectivelyVisible の結果） */
  visible: boolean;
  /** 直属の第1階層グループが実効的に表示されているか */
  parentVisible: boolean;
  pending: boolean;
  /** renderable:false（調整レイヤー等）。合成に含められないため押せない */
  disabled: boolean;
  onToggle: (id: number) => void;
}

export function LayerPill({
  id,
  label,
  visible,
  parentVisible,
  pending,
  disabled,
  onToggle
}: Props) {
  return (
    <button
      type='button'
      disabled={disabled}
      aria-pressed={visible}
      aria-label={label}
      onClick={() => onToggle(id)}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-[5px] text-xs',
        visible ? 'bg-primary-soft text-primary font-semibold' : FLOATING_INSET,
        disabled && 'cursor-not-allowed opacity-45',
        !disabled && !parentVisible && 'opacity-50'
      )}
    >
      {pending && <BrandSpinner size={11} />}
      {label}
    </button>
  );
}

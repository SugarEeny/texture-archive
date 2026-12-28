import { RotationAwareSlider as Slider } from '../common/RotationAwareSlider';
import { SEEKBAR_HIT_AREA } from '../common/seekBarStyles';
import type { ComponentProps, ReactNode } from 'react';
import type { Slider as UiSlider } from '../ui/slider';

type SliderProps = ComponentProps<typeof UiSlider>;

interface Props {
  min: number;
  max: number;
  step?: number;
  value: number;
  onValueChange: (value: number) => void;
  onValueCommit?: (value: number) => void;
  dir?: SliderProps['dir'];
  className?: string;
  /** シークバー上にオーバーレイするマーカー等 */
  children?: ReactNode;
  /**
   * ドラッグ中かどうかをポインタイベントで持ちたい消費側（音声の useSeekScrub）向け。
   * 既定は未指定＝ Slider へ何も渡らず、既存呼び出し元の挙動は変わらない。
   */
  onPointerDown?: () => void;
  onPointerUp?: () => void;
  /** aria-label をそのまま Slider Root（data-slot='slider'）へ通す。既存は未指定のまま */
  ariaLabel?: string;
}

/** 画像/動画ビューアー共通シークバー。shadcn Slider ベースで色を統一する。 */
export function ViewerSeekBar({
  min,
  max,
  step = 1,
  value,
  onValueChange,
  onValueCommit,
  dir,
  className,
  children,
  onPointerDown,
  onPointerUp,
  ariaLabel
}: Props) {
  return (
    <div className='relative'>
      <Slider
        dir={dir}
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={([v]) => onValueChange(v)}
        onValueCommit={onValueCommit ? ([v]) => onValueCommit(v) : undefined}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        // cursor は継承プロパティなので Root への付与だけでトラック/つまみ両方に効く。
        // トラックの色は ui/slider の既定（bg-muted）のまま — 3箇所とも ViewerFloatingPanel の
        // 内側で絵の上には載らないので、固定色で上書きする理由が無い
        className={`cursor-pointer ${SEEKBAR_HIT_AREA} [&_[data-slot=slider-range]]:bg-primary ${className ?? ''}`}
      />
      {/* マーカー等のオーバーレイ（pointer-events-none） */}
      {children}
    </div>
  );
}

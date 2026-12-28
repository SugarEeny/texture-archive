/**
 * 責務: ビューアーの CSS 擬似回転（90°）中だけ、指の縦位置から値を求める Slider。
 * 利用元: ViewerSeekBar / MiniPlayer 系 / 音声トランスポートバー
 * 依存: ui/slider / ViewerRotationContext / rotatedSliderValue
 * 注意: 回転していない（既定）ときは ui/slider をそのまま描くだけで挙動は変わらない。
 *       回転中は capture 段階で pointer を横取りし Radix へは渡さない（キーボードは Radix のまま）。
 *       単一つまみ（value は 1 要素）専用。
 */
import { useRef } from 'react';
import type { ComponentProps, PointerEvent } from 'react';
import { Slider } from '../ui/slider';
import { useViewerRotation } from '../../contexts/ViewerRotationContext';
import { valueFromRotatedPointer } from '../../hooks/viewer/rotatedSliderValue';

type Props = ComponentProps<typeof Slider>;

export function RotationAwareSlider(props: Props) {
  const rotation = useViewerRotation();
  const dragRef = useRef<{ rect: DOMRect; last: number } | null>(null);
  if (rotation === 0) return <Slider {...props} />;

  const { min = 0, max = 100, step = 1, dir, disabled } = props;
  const compute = (e: PointerEvent<HTMLElement>, rect: DOMRect) =>
    valueFromRotatedPointer({
      rotation,
      clientX: e.clientX,
      clientY: e.clientY,
      rect,
      min,
      max,
      step,
      rtl: dir === 'rtl'
    });

  const handleDown = (e: PointerEvent<HTMLSpanElement>) => {
    if (disabled) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const last = compute(e, rect);
    dragRef.current = { rect, last };
    props.onPointerDown?.(e);
    props.onValueChange?.([last]);
  };
  const handleMove = (e: PointerEvent<HTMLSpanElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    drag.last = compute(e, drag.rect);
    props.onValueChange?.([drag.last]);
  };
  const handleUp = (e: PointerEvent<HTMLSpanElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    dragRef.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    props.onValueCommit?.([drag.last]);
    props.onPointerUp?.(e);
  };

  return (
    <Slider
      {...props}
      onPointerDownCapture={handleDown}
      onPointerMoveCapture={handleMove}
      onPointerUpCapture={handleUp}
      onPointerCancelCapture={handleUp}
    />
  );
}

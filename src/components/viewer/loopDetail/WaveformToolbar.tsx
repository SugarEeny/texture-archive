/** 拡大波形の下のツールバー。[−] スライダー [+] ×倍率 / 操作の案内 / [全体] [区間に合わせる] */
import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { formatZoom, spanToSlider, zoomFactor, type WaveformView } from '@/utils/waveformView';

interface Props {
  view: WaveformView;
  duration: number;
  /** 区間が確定していなければ false（[区間に合わせる] を無効にする） */
  hasRange: boolean;
  onSlider: (s: number) => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onShowAll: () => void;
  onShowRange: () => void;
  /** 波形の読み込み前。同じ高さで場所を取るために出し、操作は全部無効にする */
  disabled?: boolean;
}

export function WaveformToolbar({
  view,
  duration,
  hasRange,
  onSlider,
  onZoomOut,
  onZoomIn,
  onShowAll,
  onShowRange,
  disabled = false
}: Props) {
  const handleSlider = (v: number[]) => onSlider(v[0]);
  return (
    <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
      <div className='flex min-w-48 flex-1 items-center gap-2'>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='縮小'
          disabled={disabled}
          onClick={onZoomOut}
        >
          <Minus />
        </Button>
        <Slider
          aria-label='拡大率'
          min={0}
          max={1}
          step={0.001}
          disabled={disabled}
          value={[spanToSlider(view.spanSec, duration)]}
          onValueChange={handleSlider}
        />
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='拡大'
          disabled={disabled}
          onClick={onZoomIn}
        >
          <Plus />
        </Button>
        <span className='w-14 text-sm text-muted-foreground tabular-nums'>
          {formatZoom(zoomFactor(view, duration))}
        </span>
      </div>
      <span className='hidden text-xs text-muted-foreground lg:inline'>
        ホイール / ピンチで拡大縮小・ドラッグで移動
      </span>
      <div className='flex gap-2'>
        <Button
          variant='outline'
          size='sm'
          className='rounded-lg'
          disabled={disabled}
          onClick={onShowAll}
        >
          全体
        </Button>
        <Button
          variant='outline'
          size='sm'
          className='rounded-lg'
          disabled={disabled || !hasRange}
          onClick={onShowRange}
        >
          区間に合わせる
        </Button>
      </div>
    </div>
  );
}
